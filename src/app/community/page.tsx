"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import AuthBox from "@/components/AuthBox";
import { api, useMe, usePoll } from "@/lib/api";
import { TIME_PRESETS } from "@/components/PlayClient";
import { ONLINE_ENABLED, multiplayerRoomHref } from "@/lib/deployment";

interface Pl { id: number; name: string; elo: number; wins: number; losses: number; draws: number; online: boolean }
interface Soc {
  leaderboard: Pl[]; chat: { id: number; name: string; text: string; at: number }[]; online: number;
  friends: { relId: number; status: string; player: Pl | null }[]; incoming: { relId: number; player: Pl | null }[]; invites: { code: string; from: string; title: string; minutes: number; inc: number }[];
}
interface Cr { id: number; name: string; authorName: string; data: string; likes: number }

export default function Community() {
  const { me, refresh, error: meError } = useMe();
  const router = useRouter();
  const { data, loading, error, reload } = usePoll<Soc>(!ONLINE_ENABLED ? null : "/api/social", 10_000);
  const { data: cr, loading: crLoading, error: crError, reload: reloadCr } = usePoll<{ creations: Cr[] }>(!ONLINE_ENABLED ? null : "/api/creations", 30_000);
  const [tab, setTab] = useState("chat");
  const [text, setText] = useState("");
  const [fname, setFname] = useState("");
  const [msg, setMsg] = useState("");
  const [chal, setChal] = useState({ variant: "standard", preset: "blitz5" });
  const hasSocialData = Boolean(data && Array.isArray(data.leaderboard) && Array.isArray(data.chat)
    && Array.isArray(data.friends) && Array.isArray(data.incoming) && Array.isArray(data.invites)
    && Number.isFinite(data.online));
  const hasCreationsData = Boolean(cr && Array.isArray(cr.creations));
  const socialIssue = error ?? (data && !hasSocialData ? "O servidor retornou dados inválidos para a comunidade." : null);
  const creationsIssue = crError ?? (cr && !hasCreationsData ? "O servidor retornou uma lista de criações inválida." : null);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    const t = text;
    setText("");
    const r = await api("/api/social", { action: "chat", text: t });
    setMsg(r.error || "");
    void reload();
  };
  const call = async (body: object) => {
    const r = await api<{ code?: string }>("/api/social", body);
    setMsg(r.error || "");
    if (r.code) router.push(multiplayerRoomHref(r.code));
    void reload();
  };
  const tabs = [["chat", "💬 Chat global"], ["friends", "🤝 Amigos"], ["rank", "🏅 Ranking"], ["gallery", "🧩 Criações"]];
  if (!ONLINE_ENABLED) return (
    <div className="panel mx-auto max-w-2xl p-6 text-center">
      <h1 className="h1 mb-2">Comunidade online</h1>
      <p className="muted mb-4">Chat, amizades, ranking e criações compartilhadas dependem da configuração do backend Supabase. Suas criações locais e o progresso do jogo continuam disponíveis neste navegador.</p>
      <div className="flex flex-wrap justify-center gap-2"><Link className="btn btn-primary" href="/creator">Abrir o criador</Link><Link className="btn" href="/profile">Ver progresso local</Link></div>
    </div>
  );
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="h1">Comunidade</h1>
      <p className="muted mb-3">{hasSocialData ? `${data!.online} jogador(es) online agora.` : socialIssue ? "Status online indisponível." : loading ? "Conectando à comunidade…" : "Aguardando dados da comunidade…"}</p>
      {meError && <p role="status" className="mb-2 rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-200">Não foi possível atualizar a sessão: {meError} O chat e as ferramentas de conta continuam acessíveis.</p>}
      {socialIssue && <p role="alert" className="mb-2 rounded-lg border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-200">{hasSocialData ? "Exibindo os últimos dados recebidos; a atualização falhou." : "Não foi possível carregar a comunidade."} {socialIssue}</p>}
      {creationsIssue && <p role="alert" className="mb-2 rounded-lg border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-200">{hasCreationsData ? "Exibindo as últimas criações recebidas; a atualização falhou." : "Não foi possível carregar as criações compartilhadas."} {creationsIssue}</p>}
      <div className="tabs">{tabs.map(([k, l]) => <button key={k} className={`tab ${tab === k ? "tab-on" : ""}`} onClick={() => setTab(k)}>{l}</button>)}</div>
      {msg && <p className="mb-2 text-sm text-amber-300">{msg}</p>}
      {tab === "chat" && (
        <div className="panel flex h-[60vh] flex-col p-3">
          <div className="flex-1 space-y-1 overflow-y-auto text-sm">{(hasSocialData ? data!.chat : []).map((m) => <p key={m.id}><span className="muted text-xs">{new Date(m.at).toLocaleTimeString().slice(0, 5)}</span> <b className="text-[var(--accent)]">{m.name}</b>: {m.text}</p>)}</div>
          {me ? <form onSubmit={send} className="mt-2 flex gap-2"><input className="input" value={text} maxLength={240} onChange={(e) => setText(e.target.value)} placeholder="Diga olá ao mundo do xadrez…" /><button className="btn btn-primary">Enviar</button></form> : <div className="mt-3"><AuthBox onDone={refresh} /></div>}
        </div>
      )}
      {tab === "friends" && (!me ? <AuthBox onDone={refresh} /> : (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="panel p-4">
            <h3 className="mb-2 font-bold">Adicionar amigo</h3>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void call({ action: "add", name: fname }); setFname(""); }}><input className="input" placeholder="Nome exato do jogador" value={fname} onChange={(e) => setFname(e.target.value)} /><button className="btn btn-primary">Enviar</button></form>
            {hasSocialData && data!.incoming.length > 0 && <><h4 className="label mt-4">Pedidos recebidos</h4>{data!.incoming.map((r) => <div key={r.relId} className="flex items-center justify-between py-1 text-sm"><b>{r.player?.name}</b><span className="flex gap-1"><button className="btn btn-primary" onClick={() => call({ action: "accept", relId: r.relId })}>Aceitar</button><button className="btn" onClick={() => call({ action: "remove", relId: r.relId })}>Recusar</button></span></div>)}</>}
            {hasSocialData && data!.invites.length > 0 && <><h4 className="label mt-4">Convites para partidas</h4>{data!.invites.map((i) => <div key={i.code} className="flex items-center justify-between rounded-lg bg-[var(--accent)]/15 p-2 text-sm"><span><b>{i.from}</b> te desafiou: {i.title} {i.minutes ? `${i.minutes}+${i.inc}` : "∞"}</span><Link className="btn btn-primary" href={multiplayerRoomHref(i.code)}>Aceitar</Link></div>)}</>}
          </div>
          <div className="panel p-4">
            <h3 className="mb-2 font-bold">Meus amigos</h3>
            <div className="mb-2 flex gap-2 text-xs">
              <select className="input" value={chal.variant} onChange={(e) => setChal({ ...chal, variant: e.target.value })}><option value="standard">Clássico</option><option value="chess960:518">Chess960</option><option value="atomic">Atômico</option><option value="crazyhouse">Crazyhouse</option><option value="capablanca">Capablanca</option><option value="koth">Rei da Colina</option></select>
              <select className="input" value={chal.preset} onChange={(e) => setChal({ ...chal, preset: e.target.value })}>{TIME_PRESETS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
            </div>
            {(hasSocialData ? data!.friends : []).map((f) => (
              <div key={f.relId} className="flex items-center justify-between py-1.5 text-sm">
                <span><span className={f.player?.online ? "text-green-400" : "opacity-40"}>●</span> <b>{f.player?.name}</b> <span className="muted">({f.player?.elo})</span>{f.status === "outgoing" && <span className="chip ml-2">pendente</span>}</span>
                <span className="flex gap-1">{f.status === "friend" && <button className="btn btn-primary" onClick={() => { const t = TIME_PRESETS.find((x) => x.id === chal.preset)!; void call({ action: "challenge", friendId: f.player!.id, variant: chal.variant, minutes: t.min, inc: t.inc }); }}>⚔ Desafiar</button>}<button className="btn" onClick={() => call({ action: "remove", relId: f.relId })}>✕</button></span>
              </div>
            ))}
            {hasSocialData && !data!.friends.length && <p className="muted text-sm">Nenhum amigo ainda.</p>}
          </div>
        </div>
      ))}
      {tab === "rank" && (
        <div className="panel p-3">
          <table className="w-full text-sm"><thead><tr className="muted text-left text-xs"><th className="p-2">#</th><th>Jogador</th><th>ELO</th><th>V</th><th>E</th><th>D</th></tr></thead>
            <tbody>{(hasSocialData ? data!.leaderboard : []).map((p, i) => <tr key={p.id} className="border-t border-[var(--border)]"><td className="p-2">{i + 1}</td><td><span className={p.online ? "text-green-400" : "opacity-30"}>●</span> <b>{p.name}</b></td><td className="font-mono">{p.elo}</td><td>{p.wins}</td><td>{p.draws}</td><td>{p.losses}</td></tr>)}</tbody></table>
          {hasSocialData && !data!.leaderboard.length && <p className="muted p-4 text-center">Sem partidas ranqueadas ainda. Jogue no Multiplayer com “Ranqueada” marcada.</p>}
        </div>
      )}
      {tab === "gallery" && (
        <div className="grid gap-3 md:grid-cols-2">
          {!hasCreationsData && crLoading && <p role="status" className="panel muted col-span-2 p-6 text-center">Carregando criações compartilhadas…</p>}
          {(hasCreationsData ? cr!.creations : []).map((c) => (
            <div key={c.id} className="panel p-4"><b>{c.name}</b><p className="muted text-xs">por {c.authorName}</p>
              <div className="mt-2 flex gap-2"><Link className="btn btn-primary" href={`/variants/play?v=${encodeURIComponent(c.data)}`}>Jogar</Link><button className="btn" onClick={async () => { const r = await api("/api/creations", { action: "like", id: c.id }); setMsg(r.error || ""); if (!r.error) void reloadCr(); }}>❤ {c.likes}</button></div></div>
          ))}
          {hasCreationsData && !cr!.creations.length && <p className="panel muted col-span-2 p-6 text-center">Nenhuma criação compartilhada. Use o <Link className="underline" href="/creator">Criador</Link> e clique em “Compartilhar”.</p>}
        </div>
      )}
    </div>
  );
}
