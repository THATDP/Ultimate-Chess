"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useSettings } from "@/lib/store";
import { contrastText, DARK_APP_COLORS, LIGHT_APP_COLORS, resolveAppTheme } from "@/lib/themes";
import { useMe } from "@/lib/api";
import NotificationBell from "@/components/NotificationBell";

const FONTS = {
  system: 'ui-sans-serif, system-ui, "Segoe UI", Roboto, sans-serif',
  serif: 'ui-serif, Georgia, Cambria, "Times New Roman", serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
};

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
  const [menuState, setMenuState] = useState<{ path: string; open: boolean }>({ path: "", open: false });
  const open = menuState.path === path && menuState.open;
  const setOpen = (next: boolean) => setMenuState({ path, open: next });
  const { me } = useMe();
  const skin = resolveAppTheme(s.appTheme, s.customThemes);
  const palette = s.theme === skin.mode ? skin.colors : s.theme === "light" ? LIGHT_APP_COLORS : DARK_APP_COLORS;
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = s.theme;
    root.dataset.productTheme = skin.id;
    root.dataset.compact = s.compact ? "1" : "0";
    root.style.colorScheme = s.theme;
    root.style.setProperty("--bg", palette.bg);
    root.style.setProperty("--panel", palette.panel);
    root.style.setProperty("--panel2", palette.panel2);
    root.style.setProperty("--text", palette.text);
    root.style.setProperty("--muted", palette.muted);
    root.style.setProperty("--border", palette.border);
    root.style.setProperty("--accent", s.accent);
    root.style.setProperty("--accent-contrast", contrastText(s.accent));
    root.style.setProperty("--font-ui", FONTS[skin.font]);
    root.style.setProperty("--panel-radius", `${skin.radius}px`);
    root.style.setProperty("--control-radius", `${Math.max(8, Math.round(skin.radius * 0.62))}px`);
    root.style.setProperty("--panel-shadow", s.theme === "light" ? "0 10px 28px rgba(25, 38, 46, .08)" : "0 16px 40px rgba(0, 0, 0, .18)");
  }, [s.theme, s.accent, s.compact, skin.id, skin.font, skin.radius, palette.bg, palette.panel, palette.panel2, palette.text, palette.muted, palette.border]);
  const groups = [...new Set(NAV.map((n) => n.group))];
  const nav = (
    <nav className="flex flex-col gap-4 overflow-y-auto p-3">
      {groups.map((g) => (
        <div key={g || "root"}>
          {g && <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] opacity-45">{g}</p>}
          {NAV.filter((n) => n.group === g).map((n) => {
            const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${active ? "bg-[var(--accent)] font-semibold text-[var(--accent-contrast)] shadow-lg" : "hover:bg-white/10"}`}>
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
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--accent)] text-xl text-[var(--accent-contrast)]">♞</span>
          <span className="leading-tight"><b className="block tracking-wide">ULTIMATE</b><span className="text-xs tracking-[0.35em] opacity-60">CHESS</span></span>
        </Link>
        {nav}
        <Link href="/profile" className="mt-auto border-t border-[var(--border)] p-4 text-sm hover:bg-white/5">
          {me ? <><b>{me.name}</b><span className="ml-2 opacity-60">ELO {me.elo}</span></> : <span className="opacity-70">Entrar / Criar conta</span>}
        </Link>
      </aside>
      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-[var(--border)] bg-[var(--panel)]/95 px-4 py-3 backdrop-blur lg:hidden">
        <Link href="/" className="flex items-center gap-2 font-bold"><span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--accent)] text-[var(--accent-contrast)]">♞</span>ULTIMATE CHESS</Link>
        <button className="btn" onClick={() => setOpen(!open)} aria-label="Menu">{open ? "✕" : "☰"}</button>
      </header>
      {open && <div className="fixed inset-x-0 bottom-0 top-[57px] z-30 overflow-y-auto bg-[var(--panel)] lg:hidden">{nav}</div>}
      <div className="fixed right-3 top-[64px] z-50 lg:top-3"><NotificationBell playerId={me?.id ?? null} /></div>
      <main className="page min-w-0 px-3 py-5 sm:px-6 lg:px-8">{children}</main>
    </div>
  );
}
