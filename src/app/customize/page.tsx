"use client";
import Board2D from "@/components/Board2D";
import { BOARD_THEMES, PIECE_SETS, SCENARIOS } from "@/lib/themes";
import { DEFAULT_SETTINGS, useSettings, type Settings } from "@/lib/store";
import { makeGame } from "@/lib/game";
import { playSound } from "@/lib/sound";

const sample = makeGame("standard", "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4").pieces();
const ACCENTS = ["#f5b942", "#38bdf8", "#f472b6", "#4ade80", "#a78bfa", "#fb923c", "#f87171", "#2dd4bf"];

export default function Customize() {
  const [s, setS] = useSettings();
  const up = <K extends keyof Settings>(k: K, v: Settings[K]) => setS({ ...s, [k]: v });
  const Toggle = ({ k, label }: { k: keyof Settings; label: string }) => (
    <label className="flex cursor-pointer items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-sm"><span>{label}</span><input type="checkbox" checked={s[k] as boolean} onChange={(e) => up(k, e.target.checked as never)} className="h-4 w-4" /></label>
  );
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="h1">Personalização</h1>
      <p className="muted mb-4">Tudo é salvo automaticamente neste navegador.</p>
      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <div className="panel p-4">
            <h3 className="mb-2 font-bold">Aparência</h3>
            <div className="flex flex-wrap items-center gap-2">
              <button className={`btn ${s.theme === "dark" ? "btn-primary" : ""}`} onClick={() => up("theme", "dark")}>🌙 Escuro</button>
              <button className={`btn ${s.theme === "light" ? "btn-primary" : ""}`} onClick={() => up("theme", "light")}>☀️ Claro</button>
              <span className="mx-2 muted text-xs">Cor de destaque:</span>
              {ACCENTS.map((c) => <button key={c} onClick={() => up("accent", c)} className="h-7 w-7 rounded-full border-2" style={{ background: c, borderColor: s.accent === c ? "#fff" : "transparent" }} />)}
              <input type="color" value={s.accent} onChange={(e) => up("accent", e.target.value)} className="h-7 w-9 rounded" />
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2"><Toggle k="compact" label="Interface compacta" /><Toggle k="mode3d" label="Tabuleiro 3D por padrão" /></div>
          </div>
          <div className="panel p-4">
            <h3 className="mb-2 font-bold">Tabuleiro</h3>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{BOARD_THEMES.map((b) => <button key={b.id} onClick={() => up("boardTheme", b.id)} className={`rounded-lg border p-1 text-xs ${s.boardTheme === b.id ? "border-[var(--accent)]" : "border-[var(--border)]"}`}><div className="grid h-10 grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <div key={i} style={{ background: (i + (i > 3 ? 1 : 0)) % 2 ? b.dark : b.light }} />)}</div>{b.name}</button>)}</div>
          </div>
          <div className="panel p-4">
            <h3 className="mb-2 font-bold">Conjunto de peças</h3>
            <div className="grid gap-2 sm:grid-cols-2">{PIECE_SETS.map((p) => <button key={p.id} onClick={() => up("pieceSet", p.id)} className={`rounded-lg border p-2 text-left text-sm ${s.pieceSet === p.id ? "border-[var(--accent)] bg-[var(--accent)]/10" : "border-[var(--border)]"}`}><b>{p.name}</b><br /><span className="muted text-[11px]">{p.license}</span></button>)}</div>
            <p className="muted mt-2 text-xs">Os SVGs ficam em /public/pieces (licenças preservadas). Estilos como Madeira, Cristal e Fantasmas são tratamentos visuais sobre esses conjuntos; no modo 3D cada conjunto define o material das peças.</p>
          </div>
          <div className="panel p-4">
            <h3 className="mb-2 font-bold">Cenário</h3>
            <select className="input" value={s.scenario} onChange={(e) => up("scenario", e.target.value)}>{SCENARIOS.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.group})</option>)}</select>
          </div>
          <div className="panel p-4">
            <h3 className="mb-2 font-bold">Jogo, som e animações</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              <Toggle k="sounds" label="Sons" /><Toggle k="animations" label="Animações de lances" /><Toggle k="coords" label="Coordenadas" /><Toggle k="highlights" label="Destacar último lance" /><Toggle k="legalDots" label="Mostrar lances legais" /><Toggle k="autoQueen" label="Promover sempre a dama" /><Toggle k="shortcuts" label="Atalhos (←/→, F, Home/End)" />
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div><span className="label">Volume: {Math.round(s.volume * 100)}%</span><input type="range" min={0} max={1} step={0.05} value={s.volume} className="w-full" onChange={(e) => up("volume", +e.target.value)} onMouseUp={() => playSound("move", s.volume)} /></div>
              <div><span className="label">Velocidade da animação: {s.animMs} ms</span><input type="range" min={60} max={600} step={20} value={s.animMs} className="w-full" onChange={(e) => up("animMs", +e.target.value)} /></div>
            </div>
            <div className="mt-3 flex gap-2"><button className="btn" onClick={() => playSound("capture", s.volume)}>Testar som</button><button className="btn" onClick={() => setS(DEFAULT_SETTINGS)}>Restaurar padrões</button></div>
          </div>
        </div>
        <div className="lg:sticky lg:top-4 lg:self-start">
          <div className="rounded-2xl p-3" style={{ background: (SCENARIOS.find((x) => x.id === s.scenario) ?? SCENARIOS[0]).bg }}><Board2D width={8} height={8} pieces={sample} orientation="w" lastMove={["f1", "c4"]} targets={{ d5: "move", f7: "capture" }} selected="c4" settings={s} /></div>
          <p className="muted mt-2 text-center text-xs">Pré-visualização</p>
        </div>
      </div>
    </div>
  );
}
