import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { Chess } from "chess.js";
import { LESSONS, lessonFen } from "../src/lib/lessons";
import { OPENINGS, splitMoves } from "../src/lib/openings";

const ENGINE_JS = resolve(process.cwd(), "public/engines/stockfish-17.1-lite-single-03e3232.js");
const ENGINE_WASM = resolve(process.cwd(), "public/engines/stockfish-17.1-lite-single-03e3232.wasm");
for (const asset of [ENGINE_JS, ENGINE_WASM]) {
  if (!existsSync(asset)) throw new Error(`Stockfish asset is missing: ${asset}`);
}

let bad = 0;
let notBest = 0;
let finished = false;
let stderr = "";
let buffer = "";
const listeners: ((line: string) => void)[] = [];
const rejectors = new Set<(error: Error) => void>();
const sf = spawn(process.execPath, [ENGINE_JS], { stdio: ["pipe", "pipe", "pipe"] });

sf.stdout.on("data", (chunk: Buffer) => {
  buffer += chunk.toString();
  let newline: number;
  while ((newline = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, newline).trim();
    buffer = buffer.slice(newline + 1);
    for (const listener of [...listeners]) listener(line);
  }
});
sf.stderr.on("data", (chunk: Buffer) => {
  stderr = (stderr + chunk.toString()).slice(-4_000);
});
function rejectPending(error: Error) {
  for (const reject of [...rejectors]) reject(error);
}
sf.on("error", (error) => rejectPending(new Error(`Could not start Stockfish: ${error.message}`)));
sf.on("exit", (code, signal) => {
  if (!finished) rejectPending(new Error(`Stockfish exited before the content audit completed (code=${code}, signal=${signal}). ${stderr}`));
});

const send = (command: string) => {
  if (!sf.stdin.writable || sf.stdin.destroyed) throw new Error("Stockfish input is closed.");
  sf.stdin.write(`${command}\n`);
};
const until = (predicate: (line: string) => boolean, timeoutMs = 120_000) => new Promise<string>((resolveLine, reject) => {
  let timer: NodeJS.Timeout;
  const cleanup = () => {
    clearTimeout(timer);
    const index = listeners.indexOf(listener);
    if (index >= 0) listeners.splice(index, 1);
    rejectors.delete(fail);
  };
  const listener = (line: string) => {
    if (!predicate(line)) return;
    cleanup();
    resolveLine(line);
  };
  const fail = (error: Error) => {
    cleanup();
    reject(error);
  };
  timer = setTimeout(() => fail(new Error(`Timed out waiting for Stockfish after ${timeoutMs} ms.`)), timeoutMs);
  listeners.push(listener);
  rejectors.add(fail);
});

interface Evaluation { cp: number; move: string; depth: number }
async function evaluateMoves(fen: string): Promise<Evaluation[]> {
  const evaluations = new Map<number, Evaluation>();
  const collectInfo = (line: string) => {
    if (!line.startsWith("info") || !line.includes(" pv ")) return;
    const tokens = line.split(/\s+/);
    const value = (key: string) => tokens[tokens.indexOf(key) + 1];
    const scoreIndex = tokens.indexOf("score");
    evaluations.set(+(value("multipv") || 1), {
      cp: tokens[scoreIndex + 1] === "cp" ? +tokens[scoreIndex + 2] : (+tokens[scoreIndex + 2] > 0 ? 10_000 : -10_000),
      move: tokens[tokens.indexOf("pv") + 1],
      depth: +value("depth"),
    });
  };
  listeners.push(collectInfo);
  try {
    send("setoption name MultiPV value 40");
    send(`position fen ${fen}`);
    send("go depth 14");
    await until((line) => line.startsWith("bestmove"), 180_000);
  } finally {
    const index = listeners.indexOf(collectInfo);
    if (index >= 0) listeners.splice(index, 1);
  }
  if (!evaluations.size) throw new Error(`Stockfish returned no evaluation for FEN: ${fen}`);
  return [...evaluations.values()];
}

async function run() {
  send("uci");
  await until((line) => line === "uciok", 30_000);

  for (const opening of OPENINGS) {
    const lines = [{ name: "main", moves: opening.moves }, ...opening.variations, ...opening.traps];
    for (const line of lines) {
      const chess = new Chess();
      for (const move of splitMoves(line.moves)) {
        try {
          chess.move(move);
        } catch {
          console.log("OPENING BAD", opening.id, line.name, move);
          bad++;
          break;
        }
      }
    }
  }

  for (const lesson of LESSONS) {
    for (const demo of lesson.demos) {
      try {
        new Chess(lessonFen(demo));
      } catch {
        console.log("DEMO BAD", lesson.id);
        bad++;
      }
    }
    for (const [index, exercise] of lesson.exercises.entries()) {
      if (exercise.kind === "puzzle") continue;
      let fen: string;
      try {
        fen = lessonFen(exercise);
        new Chess(fen);
      } catch {
        console.log("EX FEN BAD", lesson.id, index);
        bad++;
        continue;
      }
      if (exercise.kind === "move") {
        const chess = new Chess(fen);
        const legalMoves = chess.moves({ verbose: true }).map((move) => move.from + move.to + (move.promotion || ""));
        for (const solution of exercise.solutions) {
          if (!legalMoves.includes(solution)) {
            console.log("ILLEGAL SOLUTION", lesson.id, index, solution);
            bad++;
          }
        }
        const evaluations = await evaluateMoves(fen);
        const best = evaluations[0].cp;
        const scoreOf = (move: string) => evaluations.find((entry) => entry.move === move)?.cp ?? null;
        const solutions = exercise.solutions.map((move) => [move, scoreOf(move)] as const);
        const note = solutions.map(([move, score]) => `${move}:${score}`).join(",");
        const solutionIsBest = exercise.solutions.some((move) => scoreOf(move) === best);
        if (!solutionIsBest && best - Math.max(...solutions.map(([, score]) => score ?? -99_999)) > 80) {
          // Muitos exercícios ensinam regras ou movimentos específicos, não o melhor lance estratégico.
          console.log("NOTE not top engine move", lesson.id, index, "best", evaluations[0].move, best, "| sols", note);
          notBest++;
        }
      } else {
        const chess = new Chess(fen);
        const squares = new Set(chess.board().flat().filter(Boolean).map((piece) => piece!.square));
        void squares;
        for (const target of exercise.targets) {
          if (!/^[a-h][1-8]$/.test(target)) {
            console.log("BAD SQ", lesson.id, target);
            bad++;
          }
        }
      }
    }
  }

  console.log(bad ? `PROBLEMAS: ${bad}` : `CONTEÚDO OK · ${OPENINGS.length} aberturas · ${LESSONS.length} lições · Stockfish WebAssembly verificado${notBest ? ` · ${notBest} ${notBest === 1 ? "aviso de lance não top engine" : "avisos de lances não top engine"}` : ""}`);
  finished = true;
  send("quit");
  sf.stdin.end();
  process.exitCode = bad ? 1 : 0;
}

run().catch((error: unknown) => {
  console.error("CONTENT TEST FAILED:", (error as Error).message);
  finished = true;
  sf.kill();
  process.exitCode = 1;
});
