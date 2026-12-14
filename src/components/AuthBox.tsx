"use client";
import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { ONLINE_ENABLED } from "@/lib/deployment";
import { generateRecoveryCodes, normalizeUsername, RECOVERY_CODE_COUNT } from "@/lib/auth-input";
import { supabase } from "@/lib/supabase-browser";

type Mode = "login" | "register" | "recover";
type AuthResponse = {
  ok?: boolean;
  error?: string;
  sessionsRevoked?: boolean;
  session?: { access_token: string; refresh_token: string };
};

const PASSWORD_MIN = 12;
const PASSWORD_MAX = 128;

export default function AuthBox({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<Mode>("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!supabase) return setErr("A configuração pública do Supabase está ausente.");
    const canonicalUsername = normalizeUsername(username);
    if (!canonicalUsername) {
      setErr("Username inválido. Use 3–20 letras ou números, ponto, hífen ou sublinhado; sem espaços e começando/terminando com letra ou número.");
      return;
    }

    if (mode === "register" || mode === "recover") {
      if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
        setErr(`A senha deve ter entre ${PASSWORD_MIN} e ${PASSWORD_MAX} caracteres.`);
        return;
      }
      if (password !== confirmPassword) {
        setErr("As senhas não coincidem.");
        return;
      }
    } else if (!password || password.length > PASSWORD_MAX) {
      setErr("Credenciais inválidas.");
      return;
    }

    setBusy(true);
    setErr("");
    setInfo("");
    try {
      if (mode === "register") {
        const codes = generateRecoveryCodes();
        const result = await api<AuthResponse>("/api/auth", {
          action: "register",
          username: canonicalUsername,
          password,
          recoveryCodes: codes,
        });
        if (result.error || !result.ok) {
          setErr(result.error ?? "Não foi possível concluir o cadastro. Tente novamente.");
          return;
        }
        setRecoveryCodes(codes);
        setPassword("");
        setConfirmPassword("");
        setInfo("Para evitar revelar se um username já existe, a confirmação é genérica. Se a conta foi criada, estes códigos são a única forma de recuperação sem e-mail. Guarde-os antes de continuar.");
        return;
      }

      if (mode === "login") {
        const result = await api<AuthResponse>("/api/auth", {
          action: "login",
          username: canonicalUsername,
          password,
        });
        if (result.error || !result.session?.access_token || !result.session.refresh_token) {
          setErr(result.error ?? "Usuário ou senha inválidos.");
          return;
        }
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: result.session.access_token,
          refresh_token: result.session.refresh_token,
        });
        if (sessionError) {
          setErr("Não foi possível salvar a sessão. Tente entrar novamente.");
          return;
        }
        onDone();
        return;
      }

      const result = await api<AuthResponse>("/api/auth", {
        action: "recover",
        username: canonicalUsername,
        recoveryCode,
        newPassword: password,
      });
      if (result.error || !result.ok) {
        setErr(result.error ?? "Não foi possível recuperar o acesso. Confira o username e um código válido.");
        return;
      }
      setPassword("");
      setConfirmPassword("");
      setRecoveryCode("");
      setMode("login");
      setInfo(result.sessionsRevoked === false
        ? "Senha redefinida. Não foi possível encerrar todas as sessões existentes; entre novamente e encerre as demais sessões pelo perfil."
        : "Senha redefinida e sessões encerradas. Entre novamente com a nova senha.");
    } catch {
      setErr("Não foi possível concluir a solicitação. Verifique sua conexão e tente novamente.");
    } finally {
      setBusy(false);
    }
  };

  const copyRecoveryCodes = async () => {
    if (!recoveryCodes) return;
    try {
      await navigator.clipboard.writeText(recoveryCodes.join("\n"));
      setInfo("Códigos copiados. Guarde-os em um local seguro e privado.");
    } catch {
      setInfo("Selecione os códigos e copie-os manualmente para um local seguro.");
    }
  };

  if (!ONLINE_ENABLED) return (
    <div className="panel p-4 text-center">
      <p className="mb-2 font-semibold">Contas online indisponíveis nesta publicação</p>
      <p className="muted mb-3 text-sm">Configure a URL e a chave pública do Supabase para ativar as contas e os recursos online. Você ainda pode jogar e salvar progresso localmente neste navegador.</p>
      <Link className="btn btn-primary" href="/play">Jogar agora</Link>
    </div>
  );

  return (
    <div className="panel mx-auto max-w-md p-5">
      {recoveryCodes ? (
        <section aria-labelledby="recovery-codes-title" className="space-y-3">
          <h3 id="recovery-codes-title" className="font-bold">Guarde seus códigos de recuperação</h3>
          <p className="muted text-sm">Cada um dos {RECOVERY_CODE_COUNT} códigos funciona uma única vez. Eles não serão enviados por e-mail nem poderão ser vistos novamente. Sem senha e sem um destes códigos, não há recuperação segura da conta.</p>
          <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {recoveryCodes.map((code, index) => (
              <li key={code} className="rounded-lg border border-[var(--border)] bg-black/10 p-2 font-mono text-center text-xs tracking-wide">
                <span className="mr-2 opacity-50">{index + 1}.</span>{code}
              </li>
            ))}
          </ol>
          {info && <p role="status" className="text-sm text-emerald-300">{info}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={() => void copyRecoveryCodes()}>Copiar códigos</button>
            <button type="button" className="btn btn-primary" onClick={() => { setRecoveryCodes(null); setMode("login"); setInfo(""); setErr(""); }}>
              Já guardei — ir para entrar
            </button>
          </div>
        </section>
      ) : (
        <>
          {mode !== "recover" ? (
            <div className="tabs">
              <button type="button" className={`tab ${mode === "login" ? "tab-on" : ""}`} onClick={() => { setMode("login"); setErr(""); setInfo(""); }}>Entrar</button>
              <button type="button" className={`tab ${mode === "register" ? "tab-on" : ""}`} onClick={() => { setMode("register"); setErr(""); setInfo(""); }}>Criar conta</button>
            </div>
          ) : (
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-bold">Recuperar acesso</h3>
              <button type="button" className="btn text-xs" onClick={() => { setMode("login"); setErr(""); setInfo(""); }}>Voltar para entrar</button>
            </div>
          )}

          <form onSubmit={(event) => { event.preventDefault(); void submit(); }} className="space-y-3">
            <div>
              <label className="label" htmlFor="auth-username">Username</label>
              <input id="auth-username" className="input" value={username} onChange={(event) => setUsername(event.target.value)} minLength={3} maxLength={40} autoCapitalize="none" autoCorrect="off" autoComplete="username" required />
              {mode === "register" && <p className="muted mt-1 text-xs">3–20 letras/números, ponto, hífen ou sublinhado; comece e termine com letra/número. Username único, sem diferenciar maiúsculas de minúsculas.</p>}
            </div>
            {mode === "recover" && (
              <div>
                <label className="label" htmlFor="recovery-code">Código de recuperação</label>
                <input id="recovery-code" className="input font-mono" value={recoveryCode} onChange={(event) => setRecoveryCode(event.target.value)} maxLength={60} autoComplete="off" spellCheck={false} required />
              </div>
            )}
            <div>
              <label className="label" htmlFor="auth-password">{mode === "recover" ? "Nova senha" : "Senha"}</label>
              <input id="auth-password" type="password" className="input" value={password} onChange={(event) => setPassword(event.target.value)} minLength={mode === "login" ? undefined : PASSWORD_MIN} maxLength={PASSWORD_MAX} autoComplete={mode === "login" ? "current-password" : "new-password"} required />
            </div>
            {mode !== "login" && (
              <div>
                <label className="label" htmlFor="auth-password-confirm">Confirmar senha</label>
                <input id="auth-password-confirm" type="password" className="input" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} autoComplete="new-password" required />
              </div>
            )}
            {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
            {info && <p role="status" className="text-sm text-emerald-300">{info}</p>}
            <button className="btn btn-primary w-full" disabled={busy}>
              {busy ? "Aguarde…" : mode === "login" ? "Entrar" : mode === "register" ? "Criar conta" : "Redefinir senha"}
            </button>
          </form>
          {mode === "login" && <button type="button" className="btn mt-3 w-full" onClick={() => { setMode("recover"); setErr(""); setInfo(""); }}>Esqueci a senha</button>}
          {mode === "register" && <p className="muted mt-3 text-xs">Antes de continuar, você receberá códigos de recuperação de uso único. Salve-os: não usamos e-mail para recuperar contas.</p>}
          <p className="muted mt-3 text-xs">A conta usa somente username e senha. Não pedimos e-mail, Google ou login de convidado. Senhas ficam exclusivamente no Supabase Auth.</p>
        </>
      )}
    </div>
  );
}
