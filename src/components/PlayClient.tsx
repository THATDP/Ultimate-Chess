"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import GamePanel from "./GamePanel";
import { makeGame } from "@/lib/game";
import type { GameLike, VGame } from "@/lib/vengine";
import { variantTitle } from "@/lib/variants";
import { BASE_ENGINES, PERSONAS, chooseMove, variantMove, getEngine, lineCp, fmtScore, uciToSan, type MoveChoice, type EngineDef, type Persona } from "@/lib/engines";
import {
  isRecoverableGame, recordGame, useCustomEngines, useCustomOpponents, useRecoverableGames, useSettings,
  type RecoverableConfig, type RecoverableGame, type RecoverableMove,
} from "@/lib/store";
import { playSound } from "@/lib/sound";

export interface PlayConfig {
  variant: string;
  mode: "local" | "ai";
  color: "w" | "b" | "r";
  personaId: string;
  level: number;
  min: number;
  inc: number;
  startFen?: string;
}
export const TIME_PRESETS = [
  { id: "inf", label: "Sem relógio", min: 0, inc: 0 },
  { id: "bullet", label: "Bullet 1+0", min: 1, inc: 0 },
  { id: "blitz3", label: "Blitz 3+2", min: 3, inc: 2 },
  { id: "blitz5", label: "Blitz 5+0", min: 5, inc: 0 },
  { id: "rapid", label: "Rápida 10+0", min: 10, inc: 0 },
  { id: "rapid15", label: "Rápida 15+10", min: 15, inc: 10 },
  { id: "classic", label: "Clássica 30+0", min: 30, inc: 0 },
];
const fmt = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function Clock({ ms, active, label, getMs }: { ms: number | null; active: boolean; label: ReactNode; getMs?: () => number }) {
  const [, refresh] = useState(0);
  const hasTime = ms !== null;
  useEffect(() => {
    if (!hasTime || !active || !getMs) return;
    let timer = 0;
    let last = fmt(getMs());
    const update = () => {
      const current = Math.max(0, getMs());
      const next = fmt(current);
      if (next !== last) {
        last = next;
        refresh((value) => value + 1);
      }
      const untilSecond = current > 0 ? current % 1000 || 1000 : 1000;
      timer = window.setTimeout(update, Math.max(16, untilSecond));
    };
    const current = Math.max(0, getMs());
    const untilSecond = current > 0 ? current % 1000 || 1000 : 1000;
    timer = window.setTimeout(update, Math.max(16, untilSecond));
    return () => window.clearTimeout(timer);
  }, [hasTime, active, getMs]);

  const current = ms !== null && getMs ? getMs() : ms;
  return (
    <div className={`my-1 flex items-center justify-between rounded-xl border px-3 py-1.5 ${active ? "border-[var(--accent)] bg-[var(--accent)]/10" : "border-[var(--border)] bg-white/5"}`}>
      <span className="text-sm font-semibold">{label}</span>
      {current !== null && <span className={`font-mono text-xl ${current < 15000 ? "text-red-400" : ""}`}>{fmt(current)}</span>}
    </div>
  );
}

export default function PlayClient({ initial, lockVariant, onFinish, extraSide, autoStart, title, hideSetup }: { initial?: Partial<PlayConfig>; lockVariant?: boolean; onFinish?: (result: string, human: "w" | "b" | "both", reason: string) => void; extraSide?: ReactNode; autoStart?: boolean; title?: string; hideSetup?: boolean }) {
  const recoveryEnabled = !autoStart;
  const [s] = useSettings();
  const [storedRecoverableGames, setRecoverableGames] = useRecoverableGames();
  const recoverableGames = useMemo(
    () => storedRecoverableGames.filter(isRecoverableGame).sort((a, b) => b.savedAt - a.savedAt),
    [storedRecoverableGames],
  );
  const initialVariant = initial?.variant;
  const initialMode = initial?.mode;
  const initialColor = initial?.color;
  const initialPersonaId = initial?.personaId;
  const initialLevel = initial?.level;
  const initialMin = initial?.min;
  const initialInc = initial?.inc;
  const initialStartFen = initial?.startFen;
  const defaultConfig = useMemo<PlayConfig>(() => ({
    variant: initialVariant ?? s.defaultVariant, mode: initialMode ?? s.defaultMode,
    color: initialColor ?? s.defaultColor, personaId: initialPersonaId ?? s.defaultPersonaId,
    level: initialLevel ?? s.defaultLevel, min: initialMin ?? s.defaultMin,
    inc: initialInc ?? s.defaultInc, ...(initialStartFen === undefined ? {} : { startFen: initialStartFen }),
  }), [s.defaultVariant, s.defaultMode, s.defaultColor, s.defaultPersonaId, s.defaultLevel, s.defaultMin, s.defaultInc, initialVariant, initialMode, initialColor, initialPersonaId, initialLevel, initialMin, initialInc, initialStartFen]);
  const [cfgOverrides, setCfgOverrides] = useState<Partial<PlayConfig>>({});
  const setupConfig = useMemo(() => ({ ...defaultConfig, ...cfgOverrides }), [defaultConfig, cfgOverrides]);
  const [activeConfig, setActiveConfig] = useState<PlayConfig | null>(null);
  const cfg = activeConfig ?? setupConfig;
  const setCfg = useCallback((value: PlayConfig | ((previous: PlayConfig) => PlayConfig)) => {
    setCfgOverrides((previous) => {
      const current = { ...defaultConfig, ...previous };
      const next = typeof value === "function" ? value(current) : value;
      const overrides: Partial<PlayConfig> = {};
      for (const key of Object.keys(defaultConfig) as (keyof PlayConfig)[]) {
        if (next[key] !== defaultConfig[key]) Object.assign(overrides, { [key]: next[key] });
      }
      return overrides;
    });
  }, [defaultConfig]);
  const [customs] = useCustomOpponents();
  const [customEng] = useCustomEngines();
  const engines: EngineDef[] = useMemo(() => [...BASE_ENGINES, ...customEng.map((e) => ({ id: e.id, name: e.name, kind: "uci" as const, url: e.url, desc: "Motor UCI personalizado", custom: true }))], [customEng]);
  const personas: Persona[] = useMemo(() => [...PERSONAS, ...customs], [customs]);
  const persona = personas.find((p) => p.id === cfg.personaId) || PERSONAS[1];
  const [game, setGame] = useState<GameLike | null>(null);
  const [version, setVersion] = useState(0);
  const [human, setHuman] = useState<"w" | "b" | "both">("w");
  const [thinking, setThinking] = useState(false);
  const [info, setInfo] = useState("");
  const [err, setErr] = useState("");
  const [forced, setForced] = useState<{ result: string; reason: string } | null>(null);
  const [moveOutcome, setMoveOutcome] = useState<{ version: number; status: ReturnType<GameLike["status"]> } | null>(null);
  const [flip, setFlip] = useState(false);
  const [hint, setHint] = useState<[string, string] | null>(null);
  const [msg, setMsg] = useState("");
  const clock = useRef({ w: 0, b: 0, last: 0, on: false });
  const gameRef = useRef<GameLike | null>(null);
  const readClock = useCallback((color: "w" | "b") => {
    const current = clock.current;
    const running = current.on && gameRef.current?.turn() === color;
    return current[color] - (running ? Date.now() - current.last : 0);
  }, []);
  const clockReaders = useMemo(() => ({ w: () => readClock("w"), b: () => readClock("b") }), [readClock]);
  const token = useRef(0);
  const saved = useRef(false);
  const moveHistory = useRef<RecoverableMove[]>([]);
  const currentGameId = useRef<string | null>(null);
  const currentGameCreatedAt = useRef(0);
  const currentConfig = useRef<PlayConfig | null>(null);
  const currentHuman = useRef<"w" | "b" | "both">("w");

  const removeRecoverable = useCallback((id: string | null) => {
    if (!id) return;
    setRecoverableGames((previous) => previous.filter((entry) => entry.id !== id));
  }, [setRecoverableGames]);

  const saveRecoverable = useCallback(() => {
    const current = gameRef.current;
    const id = currentGameId.current;
    const config = currentConfig.current;
    if (!recoveryEnabled || !current || !id || !config || saved.current) return;
    if (current.status().over) {
      removeRecoverable(id);
      return;
    }
    const now = Date.now();
    const snapshot: RecoverableGame = {
      version: 1,
      id,
      createdAt: currentGameCreatedAt.current || now,
      savedAt: now,
      config: { ...config } as RecoverableConfig,
      human: currentHuman.current,
      moves: moveHistory.current.map((move) => ({ ...move })),
      whiteMs: Math.max(0, readClock("w")),
      blackMs: Math.max(0, readClock("b")),
      clockRunning: clock.current.on && config.min > 0,
    };
    setRecoverableGames((previous) => [snapshot, ...previous.filter((entry) => entry.id !== id)].slice(0, 10));
  }, [readClock, recoveryEnabled, removeRecoverable, setRecoverableGames]);

  const timed = cfg.min > 0;

  const start = useCallback(() => {
    try {
      const config = cfg;
      const g = makeGame(config.variant, config.startFen);
      const h: "w" | "b" | "both" = config.mode === "local" ? "both" : config.color === "r" ? (Math.random() < 0.5 ? "w" : "b") : config.color;
      // Freeze the setup choice so a settings change cannot alter an active game.
      const now = Date.now();
      setActiveConfig(config);
      currentConfig.current = { ...config };
      currentHuman.current = h;
      currentGameId.current = `${now.toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
      currentGameCreatedAt.current = now;
      moveHistory.current = [];
      token.current++;
      saved.current = false;
      gameRef.current = g;
      setGame(g);
      setHuman(h);
      setVersion((v) => v + 1);
      setForced(null);
      setInfo("");
      setErr("");
      setHint(null);
      setMsg("");
      setFlip(false);
      clock.current = { w: config.min * 60000, b: config.min * 60000, last: now, on: config.min > 0 };
      saveRecoverable();
      if (s.sounds) playSound("start", s.volume);
    } catch (e) {
      setErr("Não foi possível iniciar: " + (e as Error).message);
    }
  }, [cfg, s.sounds, s.volume, saveRecoverable]);

  useEffect(() => {
    if (!autoStart || game) return;
    const timer = window.setTimeout(() => start(), 0);
    return () => window.clearTimeout(timer);
  }, [autoStart, game, start]);

  useEffect(() => {
    if (!game) return;
    const onPageHide = () => saveRecoverable();
    const onVisibilityChange = () => { if (document.hidden) saveRecoverable(); };
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [game, saveRecoverable]);

  const status = useMemo(() => {
    if (!game) return null;
    if (forced) return { over: true, result: forced.result, reason: forced.reason };
    if (moveOutcome?.version === version) return moveOutcome.status;
    return game.status();
  }, [game, forced, moveOutcome, version]);
  const over = !!status?.over;
  const turn = game?.turn() ?? "w";

  const resumeGame = useCallback((snapshot: unknown) => {
    if (!isRecoverableGame(snapshot)) {
      setErr("O estado salvo desta partida está inválido e não pode ser retomado.");
      const invalidId = snapshot && typeof snapshot === "object" && "id" in snapshot && typeof snapshot.id === "string"
        ? snapshot.id
        : null;
      removeRecoverable(invalidId);
      return;
    }
    try {
      const config = { ...snapshot.config } as PlayConfig;
      const restored = makeGame(config.variant, config.startFen);
      for (const move of snapshot.moves) {
        if (!restored.play(move)) throw new Error("Há um lance salvo que não é mais válido.");
      }
      if (restored.status().over) {
        removeRecoverable(snapshot.id);
        setErr("Esta partida já estava encerrada. Ela foi removida da lista de retomada.");
        return;
      }

      const now = Date.now();
      let whiteMs = snapshot.whiteMs;
      let blackMs = snapshot.blackMs;
      const running = snapshot.clockRunning && config.min > 0;
      if (running) {
        const elapsed = Math.max(0, now - snapshot.savedAt);
        if (restored.turn() === "w") whiteMs -= elapsed;
        else blackMs -= elapsed;
      }
      const timedOut = running && (restored.turn() === "w" ? whiteMs : blackMs) <= 0;
      clock.current = {
        w: Math.max(0, whiteMs),
        b: Math.max(0, blackMs),
        last: now,
        on: running && !timedOut,
      };
      currentGameId.current = snapshot.id;
      currentGameCreatedAt.current = snapshot.createdAt;
      currentConfig.current = config;
      currentHuman.current = snapshot.human;
      moveHistory.current = snapshot.moves.map((move) => ({ ...move }));
      gameRef.current = restored;
      saved.current = false;
      token.current++;
      setActiveConfig(config);
      setGame(restored);
      setHuman(snapshot.human);
      setForced(timedOut ? {
        result: restored.turn() === "w" ? "0-1" : "1-0",
        reason: "Tempo esgotado durante a pausa",
      } : null);
      setMoveOutcome(null);
      setThinking(false);
      setHint(null);
      setMsg("");
      setErr("");
      setInfo("Partida recuperada do armazenamento local");
      setFlip(false);
      setVersion((value) => value + 1);
      if (timedOut) removeRecoverable(snapshot.id);
      else saveRecoverable();
    } catch (error) {
      removeRecoverable(snapshot.id);
      setErr(`Não foi possível retomar esta partida: ${(error as Error).message}`);
    }
  }, [removeRecoverable, saveRecoverable]);

  // relógio
  useEffect(() => {
    if (!game || !timed) return;
    const t = setInterval(() => {
      const c = clock.current;
      if (!c.on || over) return;
      const el = Date.now() - c.last;
      const t0 = game.turn();
      const rem = (t0 === "w" ? c.w : c.b) - el;
      if (rem <= 0) {
        c[t0] = rem;
        c.on = false;
        removeRecoverable(currentGameId.current);
        setForced({ result: t0 === "w" ? "0-1" : "1-0", reason: "Tempo esgotado" });
      }
    }, 100);
    return () => clearInterval(t);
  }, [game, timed, over, version, removeRecoverable]);

  const applyClock = (mover: "w" | "b") => {
    const c = clock.current;
    if (!c.on) return;
    const now = Date.now();
    c[mover] = c[mover] - (now - c.last) + cfg.inc * 1000;
    c.last = now;
  };

  const doMove = useCallback(
    (m: { from?: string; to: string; promo?: string; drop?: string }) => {
      if (!game) return false;
      const mover = game.turn();
      const r = game.play(m);
      if (!r) return false;
      const savedMove: RecoverableMove = { to: m.to };
      if (m.from) savedMove.from = m.from;
      if (m.promo) savedMove.promo = m.promo;
      if (m.drop) savedMove.drop = m.drop;
      moveHistory.current.push(savedMove);
      applyClock(mover);
      const nextStatus = game.status();
      if (clock.current.on) {
        setMoveOutcome({ version: version + 1, status: nextStatus });
        if (nextStatus.over) clock.current.on = false;
      }
      setHint(null);
      setVersion((v) => v + 1);
      if (nextStatus.over) removeRecoverable(currentGameId.current);
      else saveRecoverable();
      return true;
    },
    [game, cfg.inc, version, removeRecoverable, saveRecoverable], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // IA joga
  useEffect(() => {
    if (!game || over || cfg.mode !== "ai" || human === "both" || turn === human) return;
    const my = ++token.current;
    // The engine request is an external async task; this effect owns its pending UI state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setThinking(true);
    (async () => {
      try {
        let mv: { from?: string; to: string; promo?: string; drop?: string } | null = null;
        if (game.variantId === "standard") {
          const hist = game.history().map((h) => h.san);
          const ch: MoveChoice | null = await chooseMove(game.fen(), persona, hist, engines, "play");
          if (ch) {
            mv = { from: ch.uci.slice(0, 2), to: ch.uci.slice(2, 4), promo: ch.uci[4] };
            setInfo(`${persona.avatar} ${ch.source === "livro" ? "Livro de aberturas" : ch.info || ""}`);
          }
        } else {
          const r = await variantMove(game as VGame, cfg.level);
          if (r.move) {
            mv = r.move;
            setInfo(`Minimax Ultimate · prof. ${r.depth} · ${(r.score / 100).toFixed(2)}`);
          }
        }
        if (my !== token.current) return;
        if (mv) {
          const ok = doMove(mv);
          if (!ok) setErr("O motor retornou um lance inválido.");
        }
      } catch (e) {
        if (my === token.current) setErr("Erro no motor: " + (e as Error).message);
      } finally {
        if (my === token.current) setThinking(false);
      }
    })();
  }, [version, game, over, cfg.mode, human, turn]); // eslint-disable-line react-hooks/exhaustive-deps

  // fim de partida
  useEffect(() => {
    if (!game || !status?.over || saved.current) return;
    saved.current = true;
    clock.current.on = false;
    removeRecoverable(currentGameId.current);
    const wName = human === "w" ? "Você" : cfg.mode === "ai" ? persona.name : "Brancas";
    const bName = human === "b" ? "Você" : cfg.mode === "ai" ? persona.name : "Pretas";
    let pgn = "";
    try {
      pgn = game.pgn({ White: wName, Black: bName, Result: status.result });
    } catch {
      /* ignore */
    }
    recordGame(cfg.variant, status.result, human, pgn, wName, bName, status.reason, cfg.mode === "ai" ? persona.id : undefined);
    if (s.sounds) playSound("end", s.volume);
    onFinish?.(status.result, human, status.reason);
  }, [status?.over, removeRecoverable]); // eslint-disable-line react-hooks/exhaustive-deps

  const undo = () => {
    if (!game) return;
    token.current++;
    setThinking(false);
    if (game.undo()) moveHistory.current.pop();
    if (cfg.mode === "ai" && human !== "both" && game.turn() !== human && game.undo()) moveHistory.current.pop();
    setForced(null);
    saved.current = false;
    clock.current.last = Date.now();
    clock.current.on = cfg.min > 0;
    setVersion((v) => v + 1);
    saveRecoverable();
  };
  const resign = () => {
    if (!game || over) return;
    const loser = human === "both" ? turn : human;
    removeRecoverable(currentGameId.current);
    setForced({ result: loser === "w" ? "0-1" : "1-0", reason: "Abandono" });
  };
  const offerDraw = async () => {
    if (!game || over) return;
    if (cfg.mode === "local") {
      if (window.confirm("Oferta de empate: o outro jogador aceita?")) {
        removeRecoverable(currentGameId.current);
        setForced({ result: "1/2-1/2", reason: "Empate por acordo" });
      } else setMsg("Empate recusado.");
      return;
    }
    setMsg("O adversário está avaliando…");
    let aiCp = 0;
    try {
      if (game.variantId === "standard") {
        const e = getEngine(BASE_ENGINES[0], "play");
        const r = await e.go(game.fen(), { depth: 10 });
        aiCp = r.lines[0] ? lineCp(r.lines[0]) : 0;
        if (game.turn() !== (human === "w" ? "b" : "w")) aiCp = -aiCp;
        // lineCp é do ponto de vista de quem joga; ajusta para o ponto de vista da IA
        const sideToMove = game.turn();
        const aiSide = human === "w" ? "b" : "w";
        aiCp = sideToMove === aiSide ? (r.lines[0] ? lineCp(r.lines[0]) : 0) : -(r.lines[0] ? lineCp(r.lines[0]) : 0);
      } else {
        const r = await variantMove(game as VGame, 3);
        aiCp = game.turn() === (human === "w" ? "b" : "w") ? r.score : -r.score;
      }
    } catch { /* aceita se não conseguir avaliar */ }
    if (aiCp <= 40) {
      removeRecoverable(currentGameId.current);
      setForced({ result: "1/2-1/2", reason: "Empate por acordo" });
      setMsg("");
    } else setMsg("O adversário recusou o empate (está melhor).");
  };
  const askHint = async () => {
    if (!game || game.variantId !== "standard" || over) return;
    setMsg("Calculando dica com Stockfish…");
    try {
      const e = getEngine(BASE_ENGINES[0], "hint");
      const r = await e.go(game.fen(), { depth: 12 });
      if (r.best) {
        setHint([r.best.slice(0, 2), r.best.slice(2, 4)]);
        setMsg(`Dica: ${uciToSan(game.fen(), r.best)} (${r.lines[0] ? fmtScore(r.lines[0].cp, r.lines[0].mate) : ""})`);
      }
    } catch {
      setMsg("Dica indisponível.");
    }
  };

  const canMove = !!game && !over && (human === "both" || turn === human) && !thinking;
  const orient: "w" | "b" = human === "b" ? "b" : "w";
  const orientation = flip ? (orient === "w" ? "b" : "w") : orient;
  const oppName = cfg.mode === "ai" ? (cfg.variant === "standard" ? `${persona.avatar} ${persona.name}` : `🤖 Minimax nível ${cfg.level}`) : "Jogador 2";
  const bottomColor = orientation;
  const topColor = bottomColor === "w" ? "b" : "w";
  const nameOf = (c: "w" | "b") => (cfg.mode === "local" ? (c === "w" ? "Brancas" : "Pretas") : c === human ? "Você" : oppName);

  if (!game && !hideSetup) {
    return (
      <div className="panel mx-auto max-w-3xl p-5">
        <h2 className="mb-4 text-lg font-bold">{title || "Nova partida"}: {variantTitle(cfg.variant)}</h2>
        {recoveryEnabled && recoverableGames.length > 0 && (
          <section className="mb-5 rounded-xl border border-[var(--border)] bg-white/5 p-3" aria-labelledby="recoverable-games-title">
            <div className="mb-2">
              <h3 id="recoverable-games-title" className="font-bold">Continuar uma partida salva</h3>
              <p className="muted text-xs">Partidas locais e contra IA ficam neste navegador. Multiplayer é retomado diretamente do estado do servidor na sala.</p>
            </div>
            <div className="space-y-2">
              {recoverableGames.map((entry) => (
                <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-black/10 px-3 py-2">
                  <span className="text-sm">
                    <b>{variantTitle(entry.config.variant)}</b> · {entry.config.mode === "ai" ? "contra IA" : "2 jogadores locais"}
                    {entry.config.min > 0 ? ` · ${entry.config.min}+${entry.config.inc}` : " · sem relógio"}
                    {` · ${entry.moves.length} lance(s)`}
                  </span>
                  <div className="flex gap-2">
                    <button className="btn btn-primary" onClick={() => resumeGame(entry)}>▶ Continuar</button>
                    <button className="btn" onClick={() => window.confirm("Descartar esta partida salva?") && removeRecoverable(entry.id)}>Descartar</button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <span className="label">Modo</span>
            <div className="flex gap-2">
              <button className={`btn flex-1 ${cfg.mode === "ai" ? "btn-primary" : ""}`} onClick={() => setCfg({ ...cfg, mode: "ai" })}>Contra IA</button>
              <button className={`btn flex-1 ${cfg.mode === "local" ? "btn-primary" : ""}`} onClick={() => setCfg({ ...cfg, mode: "local" })}>2 jogadores (local)</button>
            </div>
          </div>
          {cfg.mode === "ai" && (
            <div>
              <span className="label">Sua cor</span>
              <div className="flex gap-2">
                {([["w", "♔ Brancas"], ["r", "🎲 Sorteio"], ["b", "♚ Pretas"]] as const).map(([c, l]) => (
                  <button key={c} className={`btn flex-1 ${cfg.color === c ? "btn-primary" : ""}`} onClick={() => setCfg({ ...cfg, color: c })}>{l}</button>
                ))}
              </div>
            </div>
          )}
          {cfg.mode === "ai" && cfg.variant === "standard" && (
            <div className="sm:col-span-2">
              <span className="label">Adversário (motor real com personalidade)</span>
              <select className="input" value={cfg.personaId} onChange={(e) => setCfg({ ...cfg, personaId: e.target.value })}>
                {personas.map((p) => <option key={p.id} value={p.id}>{p.avatar} {p.name} — ~{p.elo} Elo ({engines.find((e) => e.id === p.engineId)?.name ?? p.engineId})</option>)}
              </select>
              <p className="muted mt-1 text-xs">{persona.desc}</p>
            </div>
          )}
          {cfg.mode === "ai" && cfg.variant !== "standard" && (
            <div className="sm:col-span-2">
              <span className="label">Nível do motor Minimax Ultimate: {cfg.level}</span>
              <input type="range" min={1} max={5} value={cfg.level} onChange={(e) => setCfg({ ...cfg, level: +e.target.value })} className="w-full" />
              <p className="muted text-xs">O Stockfish só joga xadrez clássico; as variantes usam o motor alpha-beta próprio (profundidade 1–4).</p>
            </div>
          )}
          <div className="sm:col-span-2">
            <span className="label">Controle de tempo</span>
            <div className="flex flex-wrap gap-1.5">
              {TIME_PRESETS.map((t) => <button key={t.id} className={`chip ${cfg.min === t.min && cfg.inc === t.inc ? "chip-on" : ""}`} onClick={() => setCfg({ ...cfg, min: t.min, inc: t.inc })}>{t.label}</button>)}
            </div>
            <div className="mt-2 flex items-center gap-2 text-sm">
              Personalizado: <input type="number" min={0} max={180} className="input !w-20" value={cfg.min} onChange={(e) => setCfg({ ...cfg, min: Math.max(0, +e.target.value) })} /> min +
              <input type="number" min={0} max={60} className="input !w-20" value={cfg.inc} onChange={(e) => setCfg({ ...cfg, inc: Math.max(0, +e.target.value) })} /> s
            </div>
          </div>
        </div>
        {err && <p className="mt-3 text-sm text-red-400">{err}</p>}
        <button className="btn btn-primary mt-5 w-full !py-3 text-base" onClick={start}>▶ Iniciar partida</button>
      </div>
    );
  }
  if (!game) return null;

  return (
    <div>
      <GamePanel
        game={game}
        version={version}
        orientation={orientation}
        canMove={canMove}
        onMove={doMove}
        onFlip={() => setFlip((f) => !f)}
        arrows={hint ? [hint] : undefined}
        top={<Clock ms={timed ? 0 : null} active={!over && turn === topColor} label={<>{nameOf(topColor)} {thinking && topColor !== human && <span className="ml-1 animate-pulse text-xs opacity-70">pensando…</span>}</>} getMs={timed ? clockReaders[topColor] : undefined} />}
        bottom={<Clock ms={timed ? 0 : null} active={!over && turn === bottomColor} label={nameOf(bottomColor)} getMs={timed ? clockReaders[bottomColor] : undefined} />}
        side={
          <div className="panel p-3">
            <div className="mb-2 flex items-center justify-between">
              <b>{variantTitle(cfg.variant)}</b>
              <span className="chip">{over ? "Encerrada" : `Vez: ${turn === "w" ? "Brancas" : "Pretas"}`}</span>
            </div>
            {over && status && (
              <div className="mb-2 rounded-xl bg-[var(--accent)]/15 p-3 text-center">
                <p className="text-lg font-bold">{status.result === "1/2-1/2" ? "Empate" : status.result === "1-0" ? "Brancas vencem" : "Pretas vencem"}</p>
                <p className="muted text-sm">{status.reason} · {status.result}</p>
              </div>
            )}
            {!over && game.inCheck() && <p className="mb-2 rounded bg-red-500/20 p-1 text-center text-sm text-red-300">Xeque!</p>}
            {info && <p className="muted mb-2 text-xs">{info}</p>}
            {msg && <p className="mb-2 text-xs text-amber-300">{msg}</p>}
            {err && <p className="mb-2 text-xs text-red-400">{err}</p>}
            <div className="grid grid-cols-2 gap-1.5">
              <button className="btn" onClick={undo} disabled={!game.history().length || thinking}>↩ Desfazer</button>
              <button className="btn" onClick={askHint} disabled={game.variantId !== "standard" || over || !canMove}>💡 Dica</button>
              <button className="btn" onClick={offerDraw} disabled={over}>🤝 Empate</button>
              <button className="btn btn-danger" onClick={resign} disabled={over}>🏳 Abandonar</button>
              <button className="btn col-span-2" onClick={() => {
                saveRecoverable();
                token.current++;
                clock.current.on = false;
                gameRef.current = null;
                setActiveConfig(null);
                setGame(null);
                setThinking(false);
              }}>Nova partida / configurar</button>
            </div>
          </div>
        }
      />
      {extraSide}
    </div>
  );
}
