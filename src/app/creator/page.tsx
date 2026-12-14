"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Chess } from "chess.js";
import Board2D, { PieceImg } from "@/components/Board2D";
import { ClassicGame, makeGame } from "@/lib/game";
import { PIECE_NAMES, resolvePieceSet } from "@/lib/themes";
import { VARIANTS, configFor, encodeCustom, type CustomSpec } from "@/lib/variants";
import { boardToString, parseBoard, sqName, type Piece, type VRules } from "@/lib/vengine";
import { api, useMe } from "@/lib/api";
import { useCreations, useSettings, writeLocal } from "@/lib/store";
import { ONLINE_ENABLED } from "@/lib/deployment";

const RULES: [keyof VRules, string][] = [
  ["koth", "Rei da Colina (rei no centro vence)"], ["threeCheck", "Três xeques"], ["racing", "Corrida de reis (sem xeques; vence quem chega à última fileira)"], ["extinction", "Extinção (acabar com um tipo de peça vence)"],
  ["antichess", "Antixadrez (captura obrigatória, perder tudo vence)"], ["atomic", "Atômico (capturas explodem)"], ["crazyhouse", "Crazyhouse (soltar peças capturadas)"], ["horde", "Horda (brancas sem rei)"],
  ["wrap", "Cilíndrico (bordas laterais conectadas)"], ["noCastle", "Sem roque"], ["noDouble", "Sem passo duplo de peão"],
];
type Tool = { k: "piece"; t: string; c: "w" | "b" } | { k: "erase" } | { k: "wall" } | { k: "lava" };

export default function Creator() {
  const [s] = useSettings();
  const { me } = useMe();
  const [saved, setSaved] = useCreations();
  const [tab, setTab] = useState("board");
  const [w, setW] = useState(8);
  const [h, setH] = useState(8);
  const [name, setName] = useState("Minha variante");
  const [pcs, setPcs] = useState<Record<string, Piece>>(() => Object.fromEntries(parseBoard("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR", 8, 8).map((p, i) => [i, p]).filter(([, p]) => p).map(([i, p]) => [sqName(i as number, 8), p as Piece])));
  const [walls, setWalls] = useState<string[]>([]);
  const [lava, setLava] = useState<string[]>([]);
  const [rules, setRules] = useState<VRules>({});
  const [tool, setTool] = useState<Tool>({ k: "piece", t: "p", c: "w" });
  const [json, setJson] = useState("");
  const [msg, setMsg] = useState("");
  const [fen, setFen] = useState("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
  const set = resolvePieceSet(s.pieceSet, s.customPieceSets);

  const setup = useMemo(() => {
    const b: (Piece | null)[] = new Array(w * h).fill(null);
    for (const [sq, p] of Object.entries(pcs)) {
      const f = sq.charCodeAt(0) - 97, r = parseInt(sq.slice(1), 10) - 1;
      if (f < w && r < h) b[r * w + f] = p;
    }
    return boardToString(b, w, h);
  }, [pcs, w, h]);
  const spec: CustomSpec = { name, w, h, setup, rules, blocked: walls.filter((q) => q.charCodeAt(0) - 96 <= w && parseInt(q.slice(1), 10) <= h), hazards: lava.filter((q) => q.charCodeAt(0) - 96 <= w && parseInt(q.slice(1), 10) <= h) };
  const id = encodeCustom(spec);
  const pieces = Object.entries(pcs).filter(([sq]) => sq.charCodeAt(0) - 96 <= w && parseInt(sq.slice(1), 10) <= h).map(([sq, p]) => ({ sq, t: p.t, c: p.c }));

  const apply = (sq: string) => {
    if (tool.k === "piece") { setPcs({ ...pcs, [sq]: { t: tool.t, c: tool.c } }); setWalls(walls.filter((x) => x !== sq)); setLava(lava.filter((x) => x !== sq)); }
    else if (tool.k === "erase") { const n = { ...pcs }; delete n[sq]; setPcs(n); setWalls(walls.filter((x) => x !== sq)); setLava(lava.filter((x) => x !== sq)); }
    else if (tool.k === "wall") { const n = { ...pcs }; delete n[sq]; setPcs(n); setWalls(walls.includes(sq) ? walls.filter((x) => x !== sq) : [...walls, sq]); }
    else { const n = { ...pcs }; delete n[sq]; setPcs(n); setLava(lava.includes(sq) ? lava.filter((x) => x !== sq) : [...lava, sq]); }
  };
  const loadCfg = (vid: string) => {
    const c = configFor(vid);
    const b = parseBoard(c.setup, c.w, c.h);
    setW(c.w); setH(c.h); setRules({ ...c.rules }); setWalls(c.blocked || []); setLava(c.hazards || []); setName(c.name + " (cópia)");
    setPcs(Object.fromEntries(b.map((p, i) => [sqName(i, c.w), p]).filter(([, p]) => p) as [string, Piece][]));
  };
  const validate = (): string | null => {
    try {
      const g = makeGame(id);
      void g.moves();
      const kings = (c: "w" | "b") => pieces.filter((p) => p.t === "k" && p.c === c).length;
      const royal = !(rules.antichess || rules.extinction);
      if (royal && !rules.horde && (kings("w") !== 1 || kings("b") !== 1)) return "Cada lado precisa de exatamente 1 rei (exceto Horda, Antixadrez e Extinção).";
      if (rules.horde && kings("b") !== 1) return "A Horda precisa de 1 rei preto.";
      if (!pieces.length) return "Coloque ao menos uma peça.";
      return null;
    } catch (e) { return "Configuração inválida: " + (e as Error).message; }
  };
  const fenGame = useMemo(() => { try { return new ClassicGame(fen); } catch { return null; } }, [fen]);
  const href = `/variants/play?v=${encodeURIComponent(id)}`;

  return (
    <div className="mx-auto max-w-7xl">
      <h1 className="h1">Criador de Xadrez</h1>
      <p className="muted mb-3 max-w-3xl">Desenhe tabuleiros de 3×3 até 16×16, posicione peças (incluindo Arcebispo e Chanceler), adicione muros e lava, ative regras e condições de vitória e jogue na hora contra o motor ou um amigo. As criações podem ser salvas, exportadas em JSON e compartilhadas com a comunidade.</p>
      <div className="tabs">{[["board", "Tabuleiro e regras"], ["fen", "Editor de FEN (clássico)"], ["lib", "Minhas criações"]].map(([k, l]) => <button key={k} className={`tab ${tab === k ? "tab-on" : ""}`} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === "board" && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,560px)_1fr]">
          <div>
            <Board2D width={w} height={h} pieces={pieces} orientation="w" blocked={spec.blocked} hazards={spec.hazards} onSquare={apply} settings={{ ...s, animations: false }} />
            <div className="panel mt-3 flex flex-wrap gap-1.5 p-2">
              {(["k", "q", "r", "b", "n", "p", "a", "c"] as const).flatMap((t) => (["w", "b"] as const).map((c) => (
                <button key={t + c} title={`${PIECE_NAMES[t]} ${c === "w" ? "branco" : "preto"}`} onClick={() => setTool({ k: "piece", t, c })} className={`h-11 w-11 rounded-lg border p-0.5 ${tool.k === "piece" && tool.t === t && tool.c === c ? "border-[var(--accent)] bg-[var(--accent)]/20" : "border-[var(--border)]"}`}><PieceImg t={t} c={c} set={set} size="26px" /></button>
              )))}
              <button className={`btn ${tool.k === "erase" ? "btn-primary" : ""}`} onClick={() => setTool({ k: "erase" })}>🧽 Apagar</button>
              <button className={`btn ${tool.k === "wall" ? "btn-primary" : ""}`} onClick={() => setTool({ k: "wall" })}>🧱 Muro</button>
              <button className={`btn ${tool.k === "lava" ? "btn-primary" : ""}`} onClick={() => setTool({ k: "lava" })}>🌋 Lava</button>
            </div>
          </div>
          <div className="space-y-3">
            <div className="panel grid gap-3 p-3 sm:grid-cols-3">
              <div className="sm:col-span-3"><span className="label">Nome</span><input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></div>
              <div><span className="label">Colunas ({w})</span><input type="range" min={3} max={16} value={w} className="w-full" onChange={(e) => setW(+e.target.value)} /></div>
              <div><span className="label">Fileiras ({h})</span><input type="range" min={3} max={16} value={h} className="w-full" onChange={(e) => setH(+e.target.value)} /></div>
              <div><span className="label">Partir de</span><select className="input" defaultValue="" onChange={(e) => e.target.value && loadCfg(e.target.value)}><option value="">Modelo…</option><option value="standard">Clássico</option>{VARIANTS.filter((v) => v.id !== "random").map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></div>
              <div className="flex gap-2 sm:col-span-3"><button className="btn" onClick={() => { setPcs({}); setWalls([]); setLava([]); }}>Limpar tudo</button><span className="muted self-center text-xs">Ferramenta ativa: clique nas casas do tabuleiro.</span></div>
            </div>
            <div className="panel p-3"><h3 className="mb-2 font-bold">Regras e condições de vitória</h3>
              <div className="grid gap-1 sm:grid-cols-2">{RULES.map(([k, l]) => <label key={k} className="flex items-start gap-2 rounded-lg bg-white/5 px-2 py-1.5 text-sm"><input type="checkbox" className="mt-1" checked={!!rules[k]} onChange={(e) => setRules({ ...rules, [k]: e.target.checked || undefined })} />{l}</label>)}</div>
              <div className="mt-2"><span className="label">Peças de promoção (q r b n a c k)</span><input className="input !w-40 font-mono" value={rules.promoTo ?? ""} placeholder="qrbn" onChange={(e) => setRules({ ...rules, promoTo: e.target.value.replace(/[^qrbnack]/g, "").slice(0, 7) || undefined })} /></div>
            </div>
            <div className="panel p-3">
              <div className="flex flex-wrap gap-2">
                <Link href={href} className="btn btn-primary" onClick={(e) => { const er = validate(); if (er) { e.preventDefault(); setMsg(er); } }}>▶ Jogar esta criação</Link>
                <button className="btn" onClick={() => { const er = validate(); if (er) return setMsg(er); setSaved([{ id: Math.random().toString(36).slice(2, 8), name, data: id, date: Date.now() }, ...saved]); setMsg("Salvo em Minhas criações."); }}>💾 Salvar</button>
                <button className="btn" disabled={!ONLINE_ENABLED} onClick={async () => { const er = validate(); if (er) return setMsg(er); if (!me) return setMsg("Entre (Multiplayer/Perfil) para compartilhar."); const r = await api("/api/creations", { name, data: id }); setMsg(r.error || "Compartilhado na Comunidade! 🎉"); }}>{!ONLINE_ENABLED ? "🌍 Compartilhar (configuração necessária)" : "🌍 Compartilhar"}</button>
                <button className="btn" onClick={() => { setJson(JSON.stringify(spec, null, 2)); setMsg("JSON gerado abaixo."); }}>⬇ Exportar JSON</button>
                <button className="btn" onClick={() => { try { const x = JSON.parse(json) as CustomSpec; const c = configFor(encodeCustom(x)); const b = parseBoard(c.setup, c.w, c.h); setW(c.w); setH(c.h); setName(c.name); setRules(c.rules); setWalls(c.blocked || []); setLava(c.hazards || []); setPcs(Object.fromEntries(b.map((p, i) => [sqName(i, c.w), p]).filter(([, p]) => p) as [string, Piece][])); setMsg("Importado!"); } catch { setMsg("JSON inválido."); } }}>⬆ Importar JSON</button>
              </div>
              <textarea className="input mt-2 h-28 font-mono text-xs" value={json} onChange={(e) => setJson(e.target.value)} placeholder="JSON da criação (exporte ou cole aqui para importar)" />
              {msg && <p className="mt-2 text-sm text-amber-300">{msg}</p>}
            </div>
          </div>
        </div>
      )}
      {tab === "fen" && (
        <div className="grid gap-4 md:grid-cols-[minmax(0,480px)_1fr]">
          <div>{fenGame ? <Board2D width={8} height={8} pieces={fenGame.pieces()} orientation={fenGame.turn()} settings={s} /> : <div className="panel p-10 text-center text-red-400">FEN inválido</div>}</div>
          <div className="panel p-4">
            <label className="label">FEN</label>
            <textarea className="input font-mono text-xs" rows={3} value={fen} onChange={(e) => setFen(e.target.value)} />
            <p className="muted my-2 text-xs">{(() => { try { const c = new Chess(fen); return `Posição válida · vez das ${c.turn() === "w" ? "Brancas" : "Pretas"} · ${c.moves().length} lances legais${c.isCheckmate() ? " · XEQUE-MATE" : c.isStalemate() ? " · afogamento" : ""}`; } catch (e) { return (e as Error).message; } })()}</p>
            <div className="flex flex-wrap gap-2">
              <button className="btn" onClick={() => setFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1")}>Posição inicial</button>
              <button className="btn" onClick={() => setFen("4k3/8/8/8/8/8/8/4K3 w - - 0 1")}>Tabuleiro vazio (2 reis)</button>
              {fenGame && <Link className="btn btn-primary" href={`/training?fen=${encodeURIComponent(fen)}`}>🎯 Treinar contra o Stockfish</Link>}
              {fenGame && <Link className="btn" href="/analysis" onClick={() => writeLocal("uc.import", fen)}>🔬 Analisar</Link>}
              <button className="btn" onClick={() => { const c = new Chess(); try { c.load(fen); } catch { return; } setFen(c.fen()); }}>Normalizar</button>
            </div>
            <p className="muted mt-3 text-xs">Dica: no editor visual ao lado, monte uma posição 8×8 e use “Exportar JSON”; o campo “setup” contém a parte de tabuleiro do FEN.</p>
          </div>
        </div>
      )}
      {tab === "lib" && (
        <div className="grid gap-3 md:grid-cols-2">
          {saved.map((c) => <div key={c.id} className="panel p-4"><b>{c.name}</b><p className="muted text-xs">{new Date(c.date).toLocaleString()}</p><div className="mt-2 flex gap-2"><Link className="btn btn-primary" href={`/variants/play?v=${encodeURIComponent(c.data)}`}>Jogar</Link><button className="btn" onClick={() => { try { const x = configFor(c.data); const b = parseBoard(x.setup, x.w, x.h); setW(x.w); setH(x.h); setName(x.name); setRules(x.rules); setWalls(x.blocked || []); setLava(x.hazards || []); setPcs(Object.fromEntries(b.map((p, i) => [sqName(i, x.w), p]).filter(([, p]) => p) as [string, Piece][])); setTab("board"); } catch { /* ignore */ } }}>Editar</button><button className="btn" onClick={() => setSaved(saved.filter((x) => x.id !== c.id))}>🗑</button></div></div>)}
          {!saved.length && <p className="panel muted col-span-2 p-6 text-center">Nada salvo ainda.</p>}
        </div>
      )}
    </div>
  );
}
