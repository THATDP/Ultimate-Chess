"use client";
import { useState } from "react";
import PlayClient from "@/components/PlayClient";
import { SCENARIO_MAP } from "@/lib/themes";
import { bump, useSettings, useStats } from "@/lib/store";

interface Stage { id: string; name: string; scenario: string; variant: string; personaId?: string; level?: number; color: "w" | "b"; goal: string; story: string; min: number }
const STAGES: Stage[] = [
  { id: "s1", name: "1 · Vila dos Peões", scenario: "medieval", variant: "losalamos", level: 1, color: "w", min: 0, goal: "Vença no tabuleiro 6×6 (sem bispos).", story: "Seu mestre propõe um treino no menor tabuleiro do reino." },
  { id: "s2", name: "2 · Floresta Encantada", scenario: "floresta", variant: "koth", level: 2, color: "w", min: 0, goal: "Leve o rei ao centro ou dê mate.", story: "Um espírito guarda a colina. Chegue ao topo primeiro." },
  { id: "s3", name: "3 · Cavernas de Lava", scenario: "vulcanico", variant: "lava", level: 2, color: "w", min: 0, goal: "Vença sem perder peças na lava.", story: "Casas flamejantes consomem tudo que as toca." },
  { id: "s4", name: "4 · Castelo do Barão", scenario: "castelo", variant: "standard", personaId: "estrategica", color: "w", min: 10, goal: "Vença a estrategista (Stockfish ~1900) em 10 min.", story: "O barão joga com paciência — e com um motor de verdade." },
  { id: "s5", name: "5 · Sobrevivência: a Horda", scenario: "sombrio", variant: "horde", level: 3, color: "b", min: 0, goal: "Com as Pretas, aniquile a horda de peões.", story: "36 peões avançam. Resista e destrua-os." },
  { id: "s6", name: "6 · A Torre Final", scenario: "luxuoso", variant: "standard", personaId: "tatica", color: "w", min: 15, goal: "Vença Mirage, a Tática (Stockfish ~2300).", story: "A última fase: pura habilidade." },
];

export default function CampaignPage() {
  const [st] = useStats();
  const [set, setSet] = useSettings();
  const [cur, setCur] = useState<number | null>(null);
  const [res, setRes] = useState("");
  const unlocked = Math.min(STAGES.length - 1, st.campaign);
  const stage = cur !== null ? STAGES[cur] : null;
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="h1">Campanha</h1>
      <p className="muted mb-4">Seis fases com cenários, variantes e objetivos diferentes. Vença para desbloquear a próxima. Progresso: {Math.min(st.campaign, 6)}/6.</p>
      {!stage ? (
        <div className="grid gap-3 md:grid-cols-2">
          {STAGES.map((g, i) => {
            const locked = i > unlocked;
            const sc = SCENARIO_MAP[g.scenario];
            return (
              <button key={g.id} disabled={locked} onClick={() => { setSet({ ...set, scenario: g.scenario, boardTheme: sc.board, pieceSet: sc.pieces }); setCur(i); setRes(""); }} className="panel relative overflow-hidden p-5 text-left transition enabled:hover:-translate-y-0.5 disabled:opacity-40" style={{ background: sc.bg }}>
                <div className="absolute inset-0 bg-black/55" />
                <div className="relative">
                  <div className="flex justify-between"><b className="text-lg">{g.name}</b><span className="chip">{i < st.campaign ? "✔ Concluída" : locked ? "🔒 Bloqueada" : "▶ Disponível"}</span></div>
                  <p className="mt-1 text-sm opacity-90">{g.story}</p>
                  <p className="mt-2 text-sm font-semibold text-[var(--accent)]">Objetivo: {g.goal}</p>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <button className="btn" onClick={() => setCur(null)}>← Fases</button>
            <b>{stage.name}</b><span className="chip chip-on">{stage.goal}</span>
            {res && <span className="chip badge-ok">{res}</span>}
          </div>
          <PlayClient
            key={stage.id}
            initial={{ variant: stage.variant, mode: "ai", color: stage.color, personaId: stage.personaId || "casual", level: stage.level || 2, min: stage.min }}
            hideSetup={false}
            autoStart
            onFinish={(result, human) => {
              const win = (result === "1-0" && human === "w") || (result === "0-1" && human === "b");
              if (win) {
                const idx = STAGES.indexOf(stage);
                bump((s) => { s.campaign = Math.max(s.campaign, idx + 1); s.xp += 100; });
                setRes(idx === STAGES.length - 1 ? "Campanha concluída! 🏆" : "Fase concluída! A próxima foi desbloqueada.");
              } else setRes("Não foi desta vez — tente novamente.");
            }}
          />
        </div>
      )}
    </div>
  );
}
