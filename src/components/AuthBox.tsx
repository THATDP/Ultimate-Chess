"use client";
import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { IS_GITHUB_PAGES } from "@/lib/deployment";

export default function AuthBox({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (action: string) => {
    setBusy(true);
    setErr("");
    const r = await api("/api/auth", { action, name, password });
    setBusy(false);
    if (r.error) setErr(r.error);
    else onDone();
  };
  if (IS_GITHUB_PAGES) return (
    <div className="panel p-4 text-center">
      <p className="mb-2 font-semibold">Contas online indisponíveis nesta publicação</p>
      <p className="muted mb-3 text-sm">Para autenticação é necessário um servidor Node.js com PostgreSQL. Você ainda pode jogar e salvar progresso localmente neste navegador.</p>
      <Link className="btn btn-primary" href="/play">Jogar agora</Link>
    </div>
  );
  return (
    <div className="panel mx-auto max-w-md p-5">
      <div className="tabs">
        <button className={`tab ${mode === "login" ? "tab-on" : ""}`} onClick={() => setMode("login")}>Entrar</button>
        <button className={`tab ${mode === "register" ? "tab-on" : ""}`} onClick={() => setMode("register")}>Criar conta</button>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void submit(mode); }} className="space-y-3">
        <div><label className="label">Nome de jogador</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={20} autoComplete="username" /></div>
        <div><label className="label">Senha (mín. 6)</label><input type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} /></div>
        {err && <p className="text-sm text-red-400">{err}</p>}
        <button className="btn btn-primary w-full" disabled={busy}>{mode === "login" ? "Entrar" : "Criar conta"}</button>
      </form>
      <div className="my-3 text-center text-xs opacity-50">ou</div>
      <button className="btn w-full" disabled={busy} onClick={() => submit("guest")}>Jogar como convidado</button>
      <p className="muted mt-3 text-xs">Convidados não pontuam no ranking. Senhas são armazenadas com hash scrypt; a sessão usa cookie httpOnly.</p>
    </div>
  );
}
