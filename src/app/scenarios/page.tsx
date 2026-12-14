"use client";
import { useState } from "react";
import Board2D from "@/components/Board2D";
import { SCENARIOS, SCENARIO_MAP, BOARD_MAP } from "@/lib/themes";
import { useSettings } from "@/lib/store";
import { makeGame } from "@/lib/game";

const sample = makeGame("standard", "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4").pieces();

export default function Scenarios() {
  const [s, setS] = useSettings();
  const [g, setG] = useState<"Todos" | "Arena" | "Campanha" | "Especial">("Todos");
  const list = SCENARIOS.filter((x) => g === "Todos" || x.group === g);
  const cur = SCENARIO_MAP[s.scenario];
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="h1">Mapas e Cenários</h1>
      <p className="muted mb-3 max-w-3xl">17 ambientes. Cada cenário muda o fundo, o tabuleiro e as peças sugeridas — e no modo 3D altera céu, névoa, piso e iluminação. As regras do xadrez permanecem as mesmas. Ativo agora: <b style={{ color: cur?.accent }}>{cur?.name}</b>.</p>
      <div className="tabs">{(["Todos", "Arena", "Campanha", "Especial"] as const).map((x) => <button key={x} className={`tab ${g === x ? "tab-on" : ""}`} onClick={() => setG(x)}>{x === "Arena" ? "Arenas competitivas" : x === "Campanha" ? "Ambientes de campanha" : x === "Especial" ? "Cenários especiais" : x}</button>)}</div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((sc) => (
          <div key={sc.id} className={`overflow-hidden rounded-2xl border ${s.scenario === sc.id ? "border-[var(--accent)]" : "border-[var(--border)]"}`} style={{ background: sc.bg }}>
            <div className="p-4"><div className="pointer-events-none mx-auto w-3/5"><Board2D width={8} height={8} pieces={sample} orientation="w" settings={{ ...s, boardTheme: sc.board, pieceSet: sc.pieces, coords: false, animations: false }} /></div></div>
            <div className="bg-black/60 p-3 text-white backdrop-blur">
              <div className="flex items-center justify-between"><b>{sc.name}</b><span className="chip" style={{ color: sc.accent }}>{sc.group}</span></div>
              <p className="text-xs opacity-80">{sc.desc}</p>
              <p className="mt-1 text-[11px] opacity-60">Tabuleiro: {BOARD_MAP[sc.board].name} · peças: {sc.pieces}</p>
              <div className="mt-2 flex gap-2">
                <button className="btn btn-primary" onClick={() => setS({ ...s, scenario: sc.id, boardTheme: sc.board, pieceSet: sc.pieces, accent: sc.accent })}>Aplicar tudo</button>
                <button className="btn" onClick={() => setS({ ...s, scenario: sc.id })}>Só o cenário</button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
