"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Board2D, { PieceImg } from "./Board2D";
import type { CamView } from "./Board3D";
import { makeGame } from "@/lib/game";
import type { GameLike } from "@/lib/vengine";
import { useSettings } from "@/lib/store";
import { resolvePieceSet, SCENARIO_MAP, PIECE_NAMES } from "@/lib/themes";
import { playSound } from "@/lib/sound";

const Board3D = dynamic(() => import("./Board3D"), { ssr: false, loading: () => <div className="grid h-72 place-items-center text-sm opacity-70">Carregando cena 3D…</div> });

export interface PanelProps {
  game: GameLike;
  version: number;
  orientation: "w" | "b";
  canMove: boolean;
  onMove: (m: { from?: string; to: string; promo?: string; drop?: string }) => void;
  top?: ReactNode;
  bottom?: ReactNode;
  side?: ReactNode;
  arrows?: [string, string][];
  onFlip?: () => void;
  hideMoves?: boolean;
  onReview?: (ply: number | null) => void;
  disabledReason?: string;
}

function Pocket({ pockets, c, enabled, drop, onToggle, set }: {
  pockets: ReturnType<GameLike["pockets"]>;
  c: "w" | "b";
  enabled: boolean;
  drop: string | null;
  onToggle: (piece: string) => void;
  set: ReturnType<typeof resolvePieceSet>;
}) {
  if (!pockets) return null;
  const pieces = Object.entries(pockets[c]).filter(([, count]) => count > 0);
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-1">
      {pieces.map(([piece, count]) => (
        <button key={piece} disabled={!enabled} onClick={() => onToggle(piece)} className={`relative h-9 w-9 rounded-md border border-white/10 bg-white/5 p-0.5 ${drop === piece ? "ring-2 ring-[var(--accent)]" : ""}`} title={`Soltar ${PIECE_NAMES[piece]}`}>
          <PieceImg t={piece} c={c} set={set} size="22px" />
          <span className="absolute -right-1 -top-1 rounded-full bg-[var(--accent)] px-1 text-[10px] font-bold text-[var(--accent-contrast)]">{count}</span>
        </button>
      ))}
      {!pieces.length && <span className="text-xs opacity-50">bolso vazio</span>}
    </div>
  );
}

export default function GamePanel(p: PanelProps) {
  const { game, version } = p;
  const onMove = p.onMove;
  const [s, setS] = useSettings();
  const [promo, setPromo] = useState<{ from: string; to: string; opts: string[] } | null>(null);
  const [review, setReview] = useState<number | null>(null);
  const [view, setView] = useState<CamView>("auto");
  const [flip, setFlip] = useState(false);
  const orientation = flip ? (p.orientation === "w" ? "b" : "w") : p.orientation;
  const hist = useMemo(() => game.history(), [game, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const [selection, setSelection] = useState<{ history: typeof hist; square: string | null }>(() => ({ history: hist, square: null }));
  const [dropSelection, setDropSelection] = useState<{ history: typeof hist; piece: string | null }>(() => ({ history: hist, piece: null }));
  const sel = selection.history === hist ? selection.square : null;
  const setSel = useCallback((square: string | null) => setSelection({ history: hist, square }), [hist]);
  const drop = dropSelection.history === hist ? dropSelection.piece : null;
  const setDrop = useCallback((piece: string | null) => setDropSelection({ history: hist, piece }), [hist]);
  const live = review === null || review >= hist.length;
  const setRev = useCallback((n: number | null) => { setReview(n); p.onReview?.(n); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => {
    if (live) return game;
    try {
      return makeGame(game.variantId, review === 0 ? game.startFen() : hist[review! - 1].fen);
    } catch {
      return game;
    }
  }, [game, live, review, hist]);
  const legal = useMemo(() => (live && p.canMove ? game.moves() : []), [game, version, live, p.canMove]); // eslint-disable-line react-hooks/exhaustive-deps
  const pieces = useMemo(() => shown.pieces(), [shown, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const turn = shown.turn();
  const lastItem = live ? hist[hist.length - 1] : review && review > 0 ? hist[review - 1] : undefined;
  const lastMove = useMemo<[string, string] | null>(() => lastItem?.from ? [lastItem.from, lastItem.to] : lastItem ? [lastItem.to, lastItem.to] : null, [lastItem]);
  const checkSq = useMemo(() => {
    try {
      if (!shown.inCheck()) return null;
      return pieces.find((x) => x.t === "k" && x.c === turn)?.sq ?? null;
    } catch {
      return null;
    }
  }, [shown, pieces, turn, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const pockets = useMemo(() => shown.pockets(), [shown, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const checks = useMemo(() => game.checks?.(), [game, version]); // eslint-disable-line react-hooks/exhaustive-deps

  const targets = useMemo(() => {
    const result: Record<string, "move" | "capture"> = {};
    if (sel) for (const m of legal) if (m.from === sel) result[m.to] = m.capture ? "capture" : "move";
    if (drop) for (const m of legal) if (m.drop === drop) result[m.to] = "move";
    return result;
  }, [legal, sel, drop]);

  const prevLen = useRef(hist.length);
  useEffect(() => {
    if (hist.length > prevLen.current && s.sounds) {
      const last = hist[hist.length - 1];
      const st = game.status();
      playSound(st.over ? "end" : /[+#]/.test(last.san) ? "check" : last.capture ? "capture" : "move", s.volume);
    }
    prevLen.current = hist.length;
  }, [hist.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = useCallback((m: { from?: string; to: string; promo?: string; drop?: string }) => {
    setSel(null);
    setDrop(null);
    setPromo(null);
    onMove(m);
  }, [setSel, setDrop, onMove]);
  const tryMove = useCallback((from: string, to: string) => {
    const cands = legal.filter((m) => m.from === from && m.to === to);
    if (!cands.length) return false;
    const promos = cands.filter((m) => m.promo).map((m) => m.promo!);
    if (promos.length) {
      if (s.autoQueen && promos.includes("q")) submit({ from, to, promo: "q" });
      else setPromo({ from, to, opts: promos });
    } else submit({ from, to });
    return true;
  }, [legal, s.autoQueen, submit]);
  const onSquare = useCallback((sq: string) => {
    if (!live || !p.canMove) return;
    if (drop) {
      if (legal.some((m) => m.drop === drop && m.to === sq)) return submit({ to: sq, drop });
      setDrop(null);
      return;
    }
    if (sel && tryMove(sel, sq)) return;
    const pc = pieces.find((x) => x.sq === sq);
    if (pc && pc.c === turn && legal.some((m) => m.from === sq)) setSel(sel === sq ? null : sq);
    else setSel(null);
  }, [live, p.canMove, drop, legal, submit, setDrop, sel, tryMove, pieces, turn, setSel]);
  const onDrop = useCallback((from: string, to: string) => {
    if (live && p.canMove) tryMove(from, to);
  }, [live, p.canMove, tryMove]);

  // atalhos
  useEffect(() => {
    if (!s.shortcuts) return;
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return;
      if (e.key === "ArrowLeft") setRev(Math.max(0, (live ? hist.length : review!) - 1));
      else if (e.key === "ArrowRight") setRev(live ? null : review! + 1 >= hist.length ? null : review! + 1);
      else if (e.key === "Home") setRev(0);
      else if (e.key === "End") setRev(null);
      else if (e.key.toLowerCase() === "f") setFlip((f) => !f);
      else if (e.key === "Escape") { setSel(null); setDrop(null); setPromo(null); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [s.shortcuts, live, review, hist.length, setRev, setSel, setDrop]);

  const set = resolvePieceSet(s.pieceSet, s.customPieceSets);
  const scen = SCENARIO_MAP[s.scenario] || SCENARIO_MAP.minimalista;
  const download = () => {
    const blob = new Blob([game.pgn()], { type: "application/x-chess-pgn" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "ultimate-chess.pgn";
    a.click();
  };
  const copy = (t: string) => navigator.clipboard?.writeText(t);
  const startBlack = useMemo(() => game.startFen().split(" ")[1] === "b", [game]);
  const rows = useMemo(() => {
    const byNumber = new Map<number, { n: number; w?: number; b?: number }>();
    hist.forEach((_h, i) => {
      const idx = i + (startBlack ? 1 : 0);
      const n = Math.floor(idx / 2) + 1;
      let row = byNumber.get(n);
      if (!row) byNumber.set(n, (row = { n }));
      if (idx % 2 === 0) row.w = i + 1;
      else row.b = i + 1;
    });
    return [...byNumber.values()];
  }, [hist, startBlack]);
  const cur = live ? hist.length : review!;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,360px)]">
      <div className="min-w-0">
        {p.top}
        {pockets && <Pocket pockets={pockets} c={orientation === "w" ? "b" : "w"} enabled={p.canMove && live && turn === (orientation === "w" ? "b" : "w")} drop={drop} onToggle={(piece) => setDrop(drop === piece ? null : piece)} set={set} />}
        <div className="rounded-2xl p-2 sm:p-3" style={{ background: scen.bg }}>
          <div className="mx-auto" style={{ maxWidth: s.mode3d ? 920 : `min(100%, ${Math.round(74 * Math.min(1.4, game.width / game.height))}vh)` }}>
            {s.mode3d ? (
              <Board3D width={game.width} height={game.height} pieces={pieces} orientation={orientation} selected={sel} targets={targets} lastMove={lastMove} checkSq={checkSq} blocked={game.blocked} hazards={game.hazards} onSquare={onSquare} settings={s} view={view} />
            ) : (
              <Board2D width={game.width} height={game.height} pieces={pieces} orientation={orientation} selected={sel} targets={targets} lastMove={lastMove} checkSq={checkSq} blocked={game.blocked} hazards={game.hazards} onSquare={onSquare} onDrop={onDrop} movableColor={live && p.canMove ? turn : null} arrows={p.arrows} settings={s} />
            )}
          </div>
        </div>
        {pockets && <Pocket pockets={pockets} c={orientation === "w" ? "w" : "b"} enabled={p.canMove && live && turn === orientation} drop={drop} onToggle={(piece) => setDrop(drop === piece ? null : piece)} set={set} />}
        {p.bottom}
        {promo && (
          <div className="fixed inset-0 z-50 grid place-items-center bg-black/60" onClick={() => setPromo(null)}>
            <div className="panel flex gap-2 p-4" onClick={(e) => e.stopPropagation()}>
              <p className="mr-2 self-center text-sm">Promover para:</p>
              {promo.opts.map((o) => (
                <button key={o} className="h-16 w-16 rounded-xl border border-white/10 bg-white/5 p-1 hover:bg-white/15" onClick={() => submit({ from: promo.from, to: promo.to, promo: o })} title={PIECE_NAMES[o]}>
                  <PieceImg t={o} c={game.turn()} set={set} size="40px" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <aside className="flex min-w-0 flex-col gap-3">
        {p.side}
        {!p.hideMoves && (
          <div className="panel p-3">
            <div className="mb-2 flex flex-wrap items-center gap-1">
              <button className="btn" onClick={() => setRev(0)} title="Início (Home)">⏮</button>
              <button className="btn" onClick={() => setRev(Math.max(0, cur - 1))} title="Anterior (←)">◀</button>
              <button className="btn" onClick={() => setRev(cur + 1 >= hist.length ? null : cur + 1)} title="Próximo (→)">▶</button>
              <button className="btn" onClick={() => setRev(null)} title="Fim (End)">⏭</button>
              <span className="mx-1 h-5 w-px bg-white/10" />
              <button className="btn" onClick={() => (p.onFlip ? p.onFlip() : setFlip((f) => !f))} title="Girar tabuleiro (F)">⇅</button>
              <button className={`btn ${s.mode3d ? "btn-primary" : ""}`} onClick={() => setS({ ...s, mode3d: !s.mode3d })} title="Alternar 2D/3D">{s.mode3d ? "3D" : "2D"}</button>
            </div>
            {s.mode3d && (
              <div className="mb-2 flex flex-wrap gap-1 text-xs">
                {(["auto", "white", "black", "top", "side"] as CamView[]).map((v) => (
                  <button key={v} className={`chip ${view === v ? "chip-on" : ""}`} onClick={() => setView(v)}>{{ auto: "Padrão", white: "Brancas", black: "Pretas", top: "Topo", side: "Lateral" }[v]}</button>
                ))}
                <span className="opacity-60">· arraste para girar, role para zoom</span>
              </div>
            )}
            {checks && <div className="mb-2 flex gap-3 text-xs"><span className="chip">Brancas: {checks.w}/3 xeques</span><span className="chip">Pretas: {checks.b}/3 xeques</span></div>}
            <div className="max-h-64 overflow-y-auto text-sm">
              {rows.length === 0 && <p className="py-3 text-center opacity-60">Nenhum lance ainda.</p>}
              {rows.map((r) => (
                <div key={r.n} className="grid grid-cols-[2rem_1fr_1fr] gap-1 py-0.5">
                  <span className="opacity-50">{r.n}.</span>
                  {[r.w, r.b].map((ply, i) => (ply ? <button key={i} onClick={() => setRev(ply >= hist.length ? null : ply)} className={`rounded px-1.5 text-left font-mono ${cur === ply ? "bg-[var(--accent)] text-black" : "hover:bg-white/10"}`}>{hist[ply - 1].san}</button> : <span key={i} />))}
                </div>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap gap-1 text-xs">
              <button className="btn" onClick={() => copy(shown.fen())}>Copiar FEN</button>
              <button className="btn" onClick={() => copy(game.pgn())}>Copiar PGN</button>
              <button className="btn" onClick={download}>Baixar PGN</button>
            </div>
            {!live && <p className="mt-2 text-xs text-amber-300">Revisando lance {review} — clique em ⏭ para voltar à partida.</p>}
          </div>
        )}
      </aside>
    </div>
  );
}
