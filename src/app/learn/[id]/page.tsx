"use client";
import { use, useMemo, useState } from "react";
import Link from "next/link";
import Board2D from "@/components/Board2D";
import GamePanel from "@/components/GamePanel";
import PuzzleRunner from "@/components/PuzzleRunner";
import { ClassicGame } from "@/lib/game";
import { LESSONS, lessonFen, type Exercise } from "@/lib/lessons";
import { bump, useSettings, useStats } from "@/lib/store";
import { playSound } from "@/lib/sound";

function Demo({ demo }: { demo: (typeof LESSONS)[number]["demos"][number] }) {
  const [s] = useSettings();
  const g = useMemo(() => new ClassicGame(lessonFen(demo)), [demo]);
  return (
    <div className="mx-auto max-w-md">
      <Board2D width={8} height={8} pieces={g.pieces()} orientation="w" arrows={demo.arrows} marks={demo.marks} settings={s} />
      <p className="mt-2 text-center text-sm italic">{demo.caption}</p>
    </div>
  );
}

function MoveEx({ ex, onDone }: { ex: Extract<Exercise, { kind: "move" }>; onDone: () => void }) {
  const fen = lessonFen(ex);
  const game = useMemo(() => new ClassicGame(fen), [fen]);
  const [v, setV] = useState(0);
  const [state, setState] = useState<"play" | "ok">("play");
  const [fails, setFails] = useState(0);
  const [msg, setMsg] = useState("");
  const turn = game.turn();
  const onMove = (m: { from?: string; to: string; promo?: string }) => {
    const uci = (m.from ?? "") + m.to + (m.promo ?? "");
    if (ex.solutions.includes(uci)) {
      game.play(m);
      setV((x) => x + 1);
      setState("ok");
      setMsg("✔ Correto!");
      playSound("end", 0.4);
      onDone();
    } else {
      setFails((f) => f + 1);
      setMsg("Ainda não. " + (fails >= 1 ? `Dica: ${ex.hint}` : "Tente outra vez."));
      playSound("error", 0.3);
    }
  };
  return (
    <GamePanel game={game} version={v} orientation={turn} canMove={state === "play"} onMove={onMove} hideMoves side={
      <div className="panel p-3"><p className="font-semibold">{ex.prompt}</p><p className={`mt-2 text-sm ${state === "ok" ? "text-green-400" : "text-amber-300"}`}>{msg}</p>
        {state === "play" && <button className="btn mt-2" onClick={() => setMsg("Dica: " + ex.hint)}>💡 Dica</button>}</div>
    } />
  );
}

function SquaresEx({ ex, onDone }: { ex: Extract<Exercise, { kind: "squares" }>; onDone: () => void }) {
  const [s] = useSettings();
  const g = useMemo(() => new ClassicGame(lessonFen(ex)), [ex]);
  const [sel, setSel] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const [ok, setOk] = useState(false);
  const check = () => {
    const good = sel.length === ex.targets.length && ex.targets.every((t) => sel.includes(t));
    setOk(good);
    setMsg(good ? "✔ Perfeito!" : `Não é bem isso (${sel.length} casas marcadas). Dica: ${ex.hint}`);
    if (good) { playSound("end", 0.4); onDone(); }
  };
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_280px]">
      <div className="mx-auto w-full max-w-lg"><Board2D width={8} height={8} pieces={g.pieces()} orientation="w" marks={sel} onSquare={(sq) => !ok && setSel((x) => (x.includes(sq) ? x.filter((y) => y !== sq) : [...x, sq]))} settings={s} /></div>
      <div className="panel p-3"><p className="font-semibold">{ex.prompt}</p><p className="muted mt-1 text-xs">Clique nas casas para marcar/desmarcar.</p><div className="mt-2 flex gap-2"><button className="btn btn-primary" onClick={check} disabled={ok}>Verificar</button><button className="btn" onClick={() => setSel([])} disabled={ok}>Limpar</button></div><p className={`mt-2 text-sm ${ok ? "text-green-400" : "text-amber-300"}`}>{msg}</p></div>
    </div>
  );
}

export default function LessonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const idx = LESSONS.findIndex((l) => l.id === id);
  const lesson = LESSONS[idx];
  const [st] = useStats();
  const [demoI, setDemoI] = useState(0);
  const [exDone, setExDone] = useState<Record<number, boolean>>({});
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [finished, setFinished] = useState(false);
  if (!lesson) return <div className="panel p-6">Lição não encontrada. <Link href="/learn" className="underline">Voltar</Link></div>;
  if (idx > 0 && !st.lessonsDone[LESSONS[idx - 1].id] && !st.lessonsDone[lesson.id]) return <div className="panel p-6">🔒 Conclua a lição anterior primeiro. <Link href="/learn" className="underline">Currículo</Link></div>;
  const quizOk = lesson.quiz.every((q, i) => answers[i] === q.a);
  const exOk = lesson.exercises.every((_, i) => exDone[i]);
  const answered = lesson.quiz.every((_, i) => answers[i] !== undefined);
  const answer = (qi: number, ai: number) => {
    if (answers[qi] !== undefined) return;
    setAnswers((a) => ({ ...a, [qi]: ai }));
    const q = lesson.quiz[qi];
    if (ai !== q.a) bump((s) => { if (!s.review.some((r) => r.q === q.q)) s.review.push({ q: q.q, o: q.o, a: q.a, w: q.w, box: 0, due: Date.now() + 60000 }); });
  };
  const complete = () => {
    const wrong = lesson.quiz.filter((q, i) => answers[i] !== q.a).length;
    const score = Math.round(((lesson.quiz.length - wrong) / lesson.quiz.length) * 100);
    bump((s) => { if (!s.lessonsDone[lesson.id]) { s.xp += 50; s.day.lessons++; } s.lessonsDone[lesson.id] = Math.max(s.lessonsDone[lesson.id] || 0, score); });
    setFinished(true);
    playSound("end", 0.5);
  };
  const nextL = LESSONS[idx + 1];
  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-2 flex items-center justify-between text-sm"><Link href="/learn" className="btn">← Currículo</Link><span className="chip">Nível {lesson.level} · lição {lesson.id}</span></div>
      <h1 className="h1 mb-3">{lesson.title}</h1>
      <section className="panel mb-4 p-4">
        <h2 className="label">1 · Explicação</h2>
        {lesson.text.map((t, i) => <p key={i} className="mb-2 leading-relaxed">{t}</p>)}
        {lesson.demos.length > 0 && (
          <div className="mt-3">
            <Demo demo={lesson.demos[demoI]} />
            {lesson.demos.length > 1 && <div className="mt-2 flex justify-center gap-2"><button className="btn" disabled={demoI === 0} onClick={() => setDemoI(demoI - 1)}>◀</button><span className="chip">{demoI + 1}/{lesson.demos.length}</span><button className="btn" disabled={demoI === lesson.demos.length - 1} onClick={() => setDemoI(demoI + 1)}>▶</button></div>}
          </div>
        )}
      </section>
      {lesson.exercises.length > 0 && (
        <section className="panel mb-4 p-4">
          <h2 className="label">2 · Exercícios ({Object.values(exDone).filter(Boolean).length}/{lesson.exercises.length})</h2>
          <div className="space-y-6">
            {lesson.exercises.map((ex, i) => (
              <div key={i}>
                {ex.kind === "move" && <MoveEx ex={ex} onDone={() => setExDone((d) => ({ ...d, [i]: true }))} />}
                {ex.kind === "squares" && <SquaresEx ex={ex} onDone={() => setExDone((d) => ({ ...d, [i]: true }))} />}
                {ex.kind === "puzzle" && (
                  <div><p className="mb-2 font-semibold">{ex.prompt}</p><PuzzleRunner cat={ex.cat} count={ex.count} seed={i + 7} onDone={() => setExDone((d) => ({ ...d, [i]: true }))} /></div>
                )}
                {exDone[i] && <p className="mt-1 text-sm text-green-400">Exercício {i + 1} concluído ✔</p>}
              </div>
            ))}
          </div>
        </section>
      )}
      <section className="panel mb-4 p-4">
        <h2 className="label">3 · Perguntas</h2>
        {lesson.quiz.map((q, qi) => (
          <div key={qi} className="mb-4">
            <p className="mb-2 font-semibold">{q.q}</p>
            <div className="grid gap-1.5 sm:grid-cols-2">{q.o.map((o, ai) => { const a = answers[qi]; return <button key={ai} onClick={() => answer(qi, ai)} className={`btn !justify-start !py-2 ${a !== undefined ? (ai === q.a ? "!bg-green-600 !text-white" : ai === a ? "!bg-red-700 !text-white" : "") : ""}`}>{o}</button>; })}</div>
            {answers[qi] !== undefined && <p className={`mt-1 text-sm ${answers[qi] === q.a ? "text-green-400" : "text-amber-300"}`}>{answers[qi] === q.a ? "✔ " : "✖ "}{q.w}</p>}
          </div>
        ))}
      </section>
      {!finished ? (
        <button className="btn btn-primary w-full !py-3" disabled={!exOk || !answered} onClick={complete}>{exOk && answered ? "Concluir lição" : "Complete os exercícios e perguntas para concluir"}</button>
      ) : (
        <div className="panel p-5 text-center"><p className="text-xl font-bold">🎉 Lição concluída! +50 XP {quizOk ? "· nota 100%" : ""}</p>{nextL ? <Link href={`/learn/${nextL.id}`} className="btn btn-primary mt-3">Próxima: {nextL.title} →</Link> : <Link href="/training" className="btn btn-primary mt-3">Você terminou a escola! Vá treinar →</Link>}</div>
      )}
    </div>
  );
}
