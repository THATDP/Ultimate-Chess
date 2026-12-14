"use client";
import Link from "next/link";
import Board2D from "@/components/Board2D";
import { useSettings, useStats, levelOf, xpForLevel } from "@/lib/store";
import { LESSONS } from "@/lib/lessons";
import { useMe } from "@/lib/api";
import { ONLINE_ENABLED } from "@/lib/deployment";

const START = [
  ..."rnbqkbnr".split("").map((t, i) => ({ sq: String.fromCharCode(97 + i) + "8", t, c: "b" as const })),
  ..."pppppppp".split("").map((t, i) => ({ sq: String.fromCharCode(97 + i) + "7", t, c: "b" as const })),
  ..."PPPPPPPP".split("").map((_, i) => ({ sq: String.fromCharCode(97 + i) + "2", t: "p", c: "w" as const })),
  ..."RNBQKBNR".split("").map((t, i) => ({ sq: String.fromCharCode(97 + i) + "1", t: t.toLowerCase(), c: "w" as const })),
];

const TILES = [
  { href: "/play", t: "Jogar agora", d: "Clássico contra 12 personalidades de IA, ou 2 jogadores no mesmo aparelho. Relógios, PGN, 2D e 3D.", i: "♟️", cls: "sm:col-span-2 sm:row-span-2", g: "from-amber-500/25 to-transparent" },
  { href: "/multiplayer", t: "Multiplayer online", d: "Salas com código, partidas públicas, espectadores e chat — sincronizado pelo servidor.", i: "🌐", cls: "", g: "from-sky-500/25 to-transparent" },
  { href: "/ai", t: "Central de IAs", d: "Stockfish 17.1, personalidades, criador de adversários e arena motor × motor.", i: "🤖", cls: "", g: "from-fuchsia-500/25 to-transparent" },
  { href: "/variants", t: "17 variantes", d: "Chess960, Atômico, Crazyhouse, Capablanca, Cilíndrico, Lava e mais.", i: "🌀", cls: "sm:col-span-2", g: "from-emerald-500/25 to-transparent" },
  { href: "/learn", t: "Aprenda do zero", d: "9 níveis, 40+ lições interativas com correção automática.", i: "🎓", cls: "", g: "from-rose-500/25 to-transparent" },
  { href: "/training", t: "Treinamento", d: "Mates, táticas, defesa, finais e desafio diário gerados pelo Stockfish.", i: "🎯", cls: "", g: "from-orange-500/25 to-transparent" },
  { href: "/analysis", t: "Análise profissional", d: "Avaliação, MultiPV, gráfico, precisão e blunders — direto do motor.", i: "🔬", cls: "sm:col-span-2", g: "from-cyan-500/25 to-transparent" },
  { href: "/openings", t: "Aberturas", d: "22 aberturas com variantes, armadilhas e treino de memória.", i: "📖", cls: "", g: "from-violet-500/25 to-transparent" },
  { href: "/creator", t: "Criador de xadrez", d: "Desenhe tabuleiros, regras e posições e jogue na hora.", i: "🛠️", cls: "", g: "from-lime-500/25 to-transparent" },
];

export default function Home() {
  const [s] = useSettings();
  const [st] = useStats();
  const { me } = useMe();
  const lvl = levelOf(st.xp);
  const next = LESSONS.find((l) => !st.lessonsDone[l.id]);
  const pct = Math.round(((st.xp - xpForLevel(lvl)) / (xpForLevel(lvl + 1) - xpForLevel(lvl))) * 100);
  return (
    <div className="mx-auto max-w-6xl">
      <section className="relative overflow-hidden rounded-3xl border border-[var(--border)] p-6 sm:p-10" style={{ background: "radial-gradient(circle at 85% 20%, color-mix(in srgb, var(--accent) 30%, transparent), transparent 45%), linear-gradient(135deg, var(--panel), var(--panel2))" }}>
        <div className="grid items-center gap-8 md:grid-cols-[1.15fr_1fr]">
          <div>
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.35em] text-[var(--accent)]">O universo do xadrez</p>
            <h1 className="text-5xl font-black leading-[0.95] tracking-tight sm:text-7xl">ULTIMATE<br /><span className="text-[var(--accent)]">CHESS</span></h1>
            <p className="muted mt-5 max-w-xl text-lg">{!ONLINE_ENABLED ? "Xadrez clássico com Stockfish de verdade, variantes com regras próprias, escola do absoluto zero, análise profissional e 3D. Progresso e partidas locais ficam neste navegador." : "Xadrez clássico com Stockfish de verdade, variantes com regras próprias, escola do absoluto zero, análise profissional, 3D e multiplayer sincronizado."}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/play" className="btn btn-primary pulse !px-6 !py-3 text-base">▶ Jogar agora</Link>
              <Link href="/learn" className="btn !px-5 !py-3 text-base">🎓 Nunca joguei</Link>
              <Link href="/variants" className="btn !px-5 !py-3 text-base">🌀 Variantes</Link>
            </div>
          </div>
          <div className="floaty mx-auto w-full max-w-sm"><Board2D width={8} height={8} pieces={START} orientation="w" settings={{ ...s, coords: false, animations: false }} /></div>
        </div>
      </section>

      <section className="mt-5 grid gap-4 md:grid-cols-3">
        <div className="panel p-4">
          <p className="label">Seu progresso</p>
          <p className="text-2xl font-bold">Nível {lvl}</p>
          <div className="mt-2 h-2 overflow-hidden rounded bg-white/10"><div className="h-full bg-[var(--accent)]" style={{ width: `${Math.max(3, pct)}%` }} /></div>
          <p className="muted mt-1 text-xs">{st.xp} XP · {st.games.played} partidas · {st.puzzles.solved} problemas</p>
        </div>
        <Link href={next ? `/learn/${next.id}` : "/training"} className="panel p-4 transition hover:border-[var(--accent)]">
          <p className="label">Continuar aprendendo</p>
          <p className="text-lg font-bold">{next ? next.title : "Escola concluída! Vá para o treino"}</p>
          <p className="muted text-xs">{next ? `Nível ${next.level} · lição ${next.id}` : "Desafio diário disponível"}</p>
        </Link>
        <Link href="/multiplayer" className="panel p-4 transition hover:border-[var(--accent)]">
          <p className="label">{!ONLINE_ENABLED ? "Modo local" : "Online"}</p>
          <p className="text-lg font-bold">{me ? `Olá, ${me.name}` : !ONLINE_ENABLED ? "Progresso neste dispositivo" : "Jogue com outras pessoas"}</p>
          <p className="muted text-xs">{me ? `ELO ${me.elo} · ${me.wins}V ${me.draws}E ${me.losses}D` : !ONLINE_ENABLED ? "Contas online precisam de configurar o Supabase" : "Entre com sua conta para jogar online"}</p>
        </Link>
      </section>

      <section className="mt-5 grid auto-rows-[minmax(150px,auto)] gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {TILES.map((t) => (
          <Link key={t.href} href={t.href} className={`group relative overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--panel)] p-5 transition hover:-translate-y-1 hover:border-[var(--accent)] ${t.cls}`}>
            <div className={`absolute inset-0 bg-gradient-to-br ${t.g} opacity-70 transition group-hover:opacity-100`} />
            <div className="relative">
              <span className="text-4xl">{t.i}</span>
              <h3 className="mt-3 text-lg font-bold">{!ONLINE_ENABLED && t.href === "/multiplayer" ? "Multiplayer (Supabase necessário)" : t.t}</h3>
              <p className="muted mt-1 text-sm">{!ONLINE_ENABLED && t.href === "/multiplayer" ? "Salas online, contas, chat e torneios dependem da configuração do Supabase; os recursos locais continuam disponíveis." : t.d}</p>
            </div>
          </Link>
        ))}
      </section>
    </div>
  );
}
