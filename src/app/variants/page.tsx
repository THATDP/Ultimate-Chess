"use client";
import Link from "next/link";
import { useState } from "react";
import { VARIANTS } from "@/lib/variants";

const CATS = ["Todas", "Clássicas", "Tabuleiros", "Originais"] as const;

export default function VariantsPage() {
  const [cat, setCat] = useState<(typeof CATS)[number]>("Todas");
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 9999));
  const [n960, setN960] = useState(518);
  const list = VARIANTS.filter((v) => cat === "Todas" || v.category === cat);
  const href = (id: string) => `/variants/play?v=${encodeURIComponent(id === "random" ? `random:${seed}` : id === "chess960" ? `chess960:${n960}` : id)}`;
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="h1">Biblioteca de Variantes</h1>
      <p className="muted mb-4 max-w-3xl">Cada variante abaixo tem regras próprias implementadas no motor modular do projeto (movimentos legais, vitória e empate específicos) e pode ser jogada contra o motor Minimax Ultimate ou contra um amigo. <span className="badge-ok rounded px-1.5">Completa</span> = regras oficiais implementadas e testadas; <span className="badge-exp rounded px-1.5">Experimental</span> = regra original/autoral, jogável, ainda sem balanceamento.</p>
      <div className="tabs">{CATS.map((c) => <button key={c} className={`tab ${cat === c ? "tab-on" : ""}`} onClick={() => setCat(c)}>{c}</button>)}</div>
      <div className="grid gap-4 md:grid-cols-2">
        {list.map((v) => (
          <div key={v.id} className="panel relative overflow-hidden p-5" style={{ borderLeft: `4px solid ${v.accent}` }}>
            <div className="absolute -right-4 -top-4 text-8xl opacity-10">{v.icon}</div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-bold">{v.icon} {v.name}</h3>
                <p className="muted text-xs">{v.category} · tabuleiro {v.size}</p>
              </div>
              <span className={`chip ${v.status === "completa" ? "badge-ok" : "badge-exp"}`}>{v.status === "completa" ? "Completa" : "Experimental"}</span>
            </div>
            <p className="mt-2 text-sm">{v.summary}</p>
            <ul className="muted mt-2 list-disc space-y-0.5 pl-5 text-xs">{v.rules.map((r) => <li key={r}>{r}</li>)}</ul>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {v.id === "chess960" && <input type="number" min={0} max={959} className="input !w-24" value={n960} onChange={(e) => setN960(Math.max(0, Math.min(959, +e.target.value)))} title="Posição 0–959" />}
              {v.id === "chess960" && <button className="btn" onClick={() => setN960(Math.floor(Math.random() * 960))}>🎲</button>}
              {v.id === "random" && <input type="number" className="input !w-24" value={seed} onChange={(e) => setSeed(+e.target.value)} title="Semente" />}
              {v.id === "random" && <button className="btn" onClick={() => setSeed(Math.floor(Math.random() * 99999))}>🎲</button>}
              <Link href={href(v.id)} className="btn btn-primary">Jogar</Link>
            </div>
          </div>
        ))}
      </div>
      <div className="panel mt-6 p-4 text-sm">
        <b>Quer criar a sua?</b> <Link className="underline" href="/creator">O Criador de Xadrez</Link> permite definir tabuleiro, peças, obstáculos, lava e regras de vitória — e jogar imediatamente.
        Também há a <Link className="underline" href="/campaign">Campanha</Link> com fases em diferentes variantes.
      </div>
    </div>
  );
}
