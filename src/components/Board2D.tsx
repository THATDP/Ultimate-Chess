"use client";
import { memo, useId, type CSSProperties } from "react";
import { resolveBoardTheme, resolvePieceSet, GLYPH, PIECE_NAMES, pieceSrc, type PieceSet } from "@/lib/themes";
import type { Settings } from "@/lib/store";

export interface BoardProps {
  width: number;
  height: number;
  pieces: { sq: string; t: string; c: "w" | "b" }[];
  orientation: "w" | "b";
  selected?: string | null;
  targets?: Record<string, "move" | "capture">;
  lastMove?: [string, string] | null;
  checkSq?: string | null;
  blocked?: string[];
  hazards?: string[];
  onSquare?: (sq: string) => void;
  onDrop?: (from: string, to: string) => void;
  movableColor?: "w" | "b" | null;
  arrows?: [string, string][];
  marks?: string[];
  settings: Settings;
}

export function PieceImg({ t, c, set, size }: { t: string; c: "w" | "b"; set: PieceSet; size?: string }) {
  const filter = c === "w" ? set.filterW : set.filterB;
  const src = pieceSrc(set, c, t);
  if (!src || (!set.dir && (t === "a" || t === "c"))) {
    return (
      <span role="img" aria-label={`${PIECE_NAMES[t] || "Peça"} ${c === "w" ? "branca" : "preta"}`} className="uc-glyph" style={{ color: c === "w" ? "#fff" : "#111", WebkitTextStroke: c === "w" ? "1.2px #222" : "1px #bbb", fontSize: size || "clamp(14px, 74cqi, 52px)", position: "relative" }}>
        {GLYPH[t] || "?"}
        {(t === "a" || t === "c") && <sub style={{ fontSize: ".4em", position: "absolute", right: -2, bottom: 0 }}>{t === "a" ? "A" : "C"}</sub>}
      </span>
    );
  }
  const style: CSSProperties = { filter, width: "100%", height: "100%", display: "block", pointerEvents: "none" };
  return (
    <span style={{ position: "relative", width: "100%", height: "100%", display: "block" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={`${PIECE_NAMES[t] || "Peça"} ${c === "w" ? "branca" : "preta"}`} draggable={false} style={style} />
      {(t === "a" || t === "c") && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={pieceSrc(set, c, "n")} alt="" aria-hidden="true" draggable={false} style={{ ...style, position: "absolute", width: "46%", height: "46%", right: 0, bottom: 0, filter: filter }} />
      )}
    </span>
  );
}

function Board2D(p: BoardProps) {
  const { width: W, height: H, settings: s } = p;
  const theme = resolveBoardTheme(s.boardTheme, s.customThemes);
  const set = resolvePieceSet(s.pieceSet, s.customPieceSets);
  const arrowId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const files = Array.from({ length: W }, (_, i) => i);
  const ranks = Array.from({ length: H }, (_, i) => i);
  const dispFiles = p.orientation === "w" ? files : [...files].reverse();
  const dispRanks = p.orientation === "w" ? [...ranks].reverse() : ranks;
  const name = (f: number, r: number) => String.fromCharCode(97 + f) + (r + 1);
  const pm = new Map(p.pieces.map((x) => [x.sq, x]));
  const center = (sq: string) => {
    const f = sq.charCodeAt(0) - 97;
    const r = parseInt(sq.slice(1), 10) - 1;
    const df = dispFiles.indexOf(f);
    const dr = dispRanks.indexOf(r);
    return { x: df + 0.5, y: dr + 0.5, df, dr };
  };
  let slide: { dx: number; dy: number } | null = null;
  if (p.lastMove && s.animations) {
    const a = center(p.lastMove[0]);
    const b = center(p.lastMove[1]);
    slide = { dx: a.df - b.df, dy: a.dr - b.dr };
  }
  const lm = p.lastMove ? p.lastMove.join("") : "";
  return (
    <div style={{ background: theme.frame, padding: s.compact ? 6 : 10, borderRadius: 14, boxShadow: "0 24px 60px rgba(0,0,0,.45)", width: "100%", userSelect: "none" }}>
      <div style={{ position: "relative", width: "100%", aspectRatio: `${W} / ${H}`, display: "grid", gridTemplateColumns: `repeat(${W}, 1fr)`, gridTemplateRows: `repeat(${H}, 1fr)`, borderRadius: 6, overflow: "hidden" }}>
        {dispRanks.map((r, ri) =>
          dispFiles.map((f, fi) => {
            const sq = name(f, r);
            const light = (f + r) % 2 === 1;
            const piece = pm.get(sq);
            const isBlocked = p.blocked?.includes(sq);
            const isHaz = p.hazards?.includes(sq);
            const tgt = p.targets?.[sq];
            const isLast = s.highlights && p.lastMove && (p.lastMove[0] === sq || p.lastMove[1] === sq);
            const isSel = p.selected === sq;
            const bg = isBlocked ? "repeating-linear-gradient(0deg,#4a4f5c 0 8px,#3a3e49 8px 9px)" : isHaz ? "radial-gradient(circle at 50% 60%,#ff9a3c,#c2260a 70%)" : light ? theme.light : theme.dark;
            return (
              <div
                key={sq}
                data-sq={sq}
                onClick={() => p.onSquare?.(sq)}
                onDragOver={(e) => p.onDrop && e.preventDefault()}
                onDrop={(e) => {
                  const from = e.dataTransfer.getData("text/plain");
                  if (from && p.onDrop) p.onDrop(from, sq);
                }}
                style={{ position: "relative", background: bg, cursor: p.onSquare ? "pointer" : "default", minWidth: 0, minHeight: 0 }}
              >
                {(isLast || isSel) && <div style={{ position: "absolute", inset: 0, background: isSel ? "rgba(250,204,21,.55)" : "rgba(250,204,21,.32)" }} />}
                {p.checkSq === sq && <div style={{ position: "absolute", inset: 0, background: "radial-gradient(circle,rgba(239,68,68,.95) 0%,rgba(239,68,68,.0) 72%)" }} />}
                {p.marks?.includes(sq) && <div style={{ position: "absolute", inset: 3, border: "3px solid #38bdf8", borderRadius: "50%", boxShadow: "0 0 12px #38bdf8" }} />}
                {s.coords && fi === 0 && <span style={{ position: "absolute", left: 3, top: 1, fontSize: "clamp(8px,1.4vw,12px)", fontWeight: 700, color: light ? theme.coord : theme.light, opacity: 0.85, zIndex: 3 }}>{r + 1}</span>}
                {s.coords && ri === H - 1 && <span style={{ position: "absolute", right: 3, bottom: 0, fontSize: "clamp(8px,1.4vw,12px)", fontWeight: 700, color: light ? theme.coord : theme.light, opacity: 0.85, zIndex: 3 }}>{String.fromCharCode(97 + f)}</span>}
                {piece && (
                  <div
                    key={`${sq}${lm}${piece.t}`}
                    draggable={!!p.onDrop && p.movableColor === piece.c}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", sq);
                      p.onSquare?.(sq);
                    }}
                    className={slide && p.lastMove && p.lastMove[1] === sq ? "uc-slide" : ""}
                    style={{ position: "absolute", inset: 0, zIndex: 2, display: "grid", placeItems: "center", cursor: p.movableColor === piece.c ? "grab" : "inherit", ["--dx" as string]: slide ? `${slide.dx * 100}%` : "0", ["--dy" as string]: slide ? `${slide.dy * 100}%` : "0", ["--dur" as string]: `${s.animMs}ms` }}
                  >
                    <div style={{ position: "absolute", inset: "4%", display: "grid", placeItems: "center", containerType: "inline-size" }}>
                      <PieceImg t={piece.t} c={piece.c} set={set} />
                    </div>
                  </div>
                )}
                {tgt && s.legalDots && (tgt === "capture" || piece ? <div style={{ position: "absolute", inset: 2, borderRadius: "50%", border: "4px solid rgba(34,197,94,.75)", zIndex: 4, pointerEvents: "none" }} /> : <div style={{ position: "absolute", left: "34%", top: "34%", width: "32%", height: "32%", borderRadius: "50%", background: "rgba(34,197,94,.7)", zIndex: 4, pointerEvents: "none" }} />)}
              </div>
            );
          }),
        )}
        {p.arrows && p.arrows.length > 0 && (
          <svg viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 6 }}>
            <defs>
              <marker id={`arrow-${arrowId}`} markerWidth="4" markerHeight="4" refX="2.4" refY="2" orient="auto">
                <path d="M0,0 L4,2 L0,4 Z" fill="#fb923c" />
              </marker>
            </defs>
            {p.arrows.map(([a, b], i) => {
              const A = center(a);
              const B = center(b);
              return <line key={i} x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke="#fb923c" strokeWidth={0.16} strokeOpacity={0.85} markerEnd={`url(#arrow-${arrowId})`} strokeLinecap="round" />;
            })}
          </svg>
        )}
      </div>
    </div>
  );
}

export default memo(Board2D);
