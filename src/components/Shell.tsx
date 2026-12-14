"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useSettings } from "@/lib/store";
import { useMe } from "@/lib/api";

const NAV: { href: string; label: string; icon: string; group: string }[] = [
  { href: "/", label: "Início", icon: "🏠", group: "" },
  { href: "/play", label: "Jogar", icon: "♟️", group: "Jogar" },
  { href: "/multiplayer", label: "Multiplayer", icon: "🌐", group: "Jogar" },
  { href: "/ai", label: "IAs de Xadrez", icon: "🤖", group: "Jogar" },
  { href: "/variants", label: "Variantes", icon: "🌀", group: "Jogar" },
  { href: "/campaign", label: "Campanha", icon: "🗡️", group: "Jogar" },
  { href: "/learn", label: "Aprender do zero", icon: "🎓", group: "Evoluir" },
  { href: "/training", label: "Treinamento", icon: "🎯", group: "Evoluir" },
  { href: "/openings", label: "Aberturas", icon: "📖", group: "Evoluir" },
  { href: "/analysis", label: "Análise", icon: "🔬", group: "Evoluir" },
  { href: "/tournaments", label: "Torneios", icon: "🏆", group: "Universo" },
  { href: "/community", label: "Comunidade", icon: "💬", group: "Universo" },
  { href: "/scenarios", label: "Mapas e Cenários", icon: "🗺️", group: "Universo" },
  { href: "/creator", label: "Criador", icon: "🛠️", group: "Universo" },
  { href: "/customize", label: "Personalização", icon: "🎨", group: "Conta" },
  { href: "/profile", label: "Perfil", icon: "👤", group: "Conta" },
];

export default function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [s] = useSettings();
  const [open, setOpen] = useState(false);
  const { me } = useMe();
  useEffect(() => {
    const r = document.documentElement;
    r.dataset.theme = s.theme;
    r.style.setProperty("--accent", s.accent);
    r.dataset.compact = s.compact ? "1" : "0";
  }, [s.theme, s.accent, s.compact]);
  useEffect(() => setOpen(false), [path]);
  const groups = [...new Set(NAV.map((n) => n.group))];
  const nav = (
    <nav className="flex flex-col gap-4 overflow-y-auto p-3">
      {groups.map((g) => (
        <div key={g || "root"}>
          {g && <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] opacity-45">{g}</p>}
          {NAV.filter((n) => n.group === g).map((n) => {
            const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${active ? "bg-[var(--accent)] font-semibold text-black shadow-lg" : "hover:bg-white/10"}`}>
                <span className="w-5 text-center">{n.icon}</span>
                {n.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[236px_1fr]">
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-[var(--border)] bg-[var(--panel)] lg:flex">
        <Link href="/" className="flex items-center gap-2 px-5 py-5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--accent)] text-xl text-black">♞</span>
          <span className="leading-tight"><b className="block tracking-wide">ULTIMATE</b><span className="text-xs tracking-[0.35em] opacity-60">CHESS</span></span>
        </Link>
        {nav}
        <Link href="/profile" className="mt-auto border-t border-[var(--border)] p-4 text-sm hover:bg-white/5">
          {me ? <><b>{me.name}</b><span className="ml-2 opacity-60">ELO {me.elo}</span></> : <span className="opacity-70">Entrar / Criar conta</span>}
        </Link>
      </aside>
      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-[var(--border)] bg-[var(--panel)]/95 px-4 py-3 backdrop-blur lg:hidden">
        <Link href="/" className="flex items-center gap-2 font-bold"><span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--accent)] text-black">♞</span>ULTIMATE CHESS</Link>
        <button className="btn" onClick={() => setOpen(!open)} aria-label="Menu">{open ? "✕" : "☰"}</button>
      </header>
      {open && <div className="fixed inset-x-0 bottom-0 top-[57px] z-30 overflow-y-auto bg-[var(--panel)] lg:hidden">{nav}</div>}
      <main className="page min-w-0 px-3 py-5 sm:px-6 lg:px-8">{children}</main>
    </div>
  );
}
