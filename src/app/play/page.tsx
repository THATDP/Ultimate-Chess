"use client";
import PlayClient from "@/components/PlayClient";

export default function PlayPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="h1 mb-1">Jogar</h1>
      <p className="muted mb-5">Xadrez clássico completo (chess.js): roque, en passant, promoção, repetição, 50 lances, relógio e PGN. Jogue contra o Stockfish com personalidade ou contra um amigo no mesmo dispositivo.</p>
      <PlayClient />
    </div>
  );
}
