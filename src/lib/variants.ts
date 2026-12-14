// Biblioteca de variantes. Cada variante = configuração declarativa do motor genérico (vengine.ts).
import { chess960Back, type VConfig, type VRules } from "./vengine";

export type VariantStatus = "completa" | "experimental";
export interface VariantMeta {
  id: string;
  name: string;
  category: "Clássicas" | "Tabuleiros" | "Originais";
  status: VariantStatus;
  size: string;
  summary: string;
  rules: string[];
  accent: string;
  icon: string;
}

const STD = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";

export const VARIANTS: VariantMeta[] = [
  { id: "chess960", name: "Chess960 (Fischer Random)", category: "Clássicas", status: "completa", size: "8×8", icon: "🎲", accent: "#f5b942",
    summary: "Posição inicial sorteada entre 960 possíveis. Elimina a memorização de aberturas.",
    rules: ["As peças de trás são embaralhadas (bispos em cores opostas, rei entre as torres).", "Rochada generalizada: rei vai para c/g e a torre para d/f.", "Escolha o número da posição (0–959) ou sorteie."] },
  { id: "koth", name: "Rei da Colina", category: "Clássicas", status: "completa", size: "8×8", icon: "⛰️", accent: "#4ade80",
    summary: "Xadrez normal, mas levar o seu rei a uma das 4 casas centrais vence na hora.",
    rules: ["Regras clássicas completas.", "Vence quem colocar o rei em d4, e4, d5 ou e5.", "O xeque-mate continua valendo."] },
  { id: "threecheck", name: "Três Xeques", category: "Clássicas", status: "completa", size: "8×8", icon: "✚", accent: "#f472b6",
    summary: "Dê xeque três vezes no rei adversário para vencer.",
    rules: ["Regras clássicas.", "O terceiro xeque dado por um lado encerra a partida.", "Os contadores aparecem no painel."] },
  { id: "atomic", name: "Xadrez Atômico", category: "Clássicas", status: "completa", size: "8×8", icon: "☢️", accent: "#fb923c",
    summary: "Toda captura explode: destrói a casa e todas as peças (exceto peões) ao redor.",
    rules: ["Capturar remove capturador, capturado e peças não-peão adjacentes.", "Reis não podem capturar.", "Explodir o rei adversário vence; explodir o seu próprio é ilegal.", "Reis adjacentes não dão xeque."] },
  { id: "horde", name: "Horda", category: "Clássicas", status: "completa", size: "8×8", icon: "🧟", accent: "#ef4444",
    summary: "36 peões brancos sem rei contra o exército negro completo.",
    rules: ["Brancas: apenas peões (sem rei); peões da 1ª fileira também andam duas casas.", "Brancas vencem com xeque-mate.", "Negras vencem capturando todos os peões."] },
  { id: "racing", name: "Corrida de Reis", category: "Clássicas", status: "completa", size: "8×8", icon: "🏁", accent: "#38bdf8",
    summary: "Sem xeques! Leve seu rei à 8ª fileira primeiro.",
    rules: ["Nenhum lance pode dar xeque.", "Vence quem chegar à 8ª fileira.", "Se as brancas chegarem primeiro, as negras têm um lance para empatar chegando também."] },
  { id: "antichess", name: "Antixadrez", category: "Clássicas", status: "completa", size: "8×8", icon: "🔄", accent: "#a78bfa",
    summary: "Perca todas as suas peças para vencer. Capturar é obrigatório.",
    rules: ["Captura obrigatória (se houver várias, escolha uma).", "O rei é uma peça comum, sem xeque nem rochada.", "Vence quem ficar sem peças ou sem lances.", "Peões podem promover a rei."] },
  { id: "crazyhouse", name: "Crazyhouse", category: "Clássicas", status: "completa", size: "8×8", icon: "🏠", accent: "#fbbf24",
    summary: "Peças capturadas vão para o seu bolso e podem ser colocadas de volta no tabuleiro.",
    rules: ["Um lance pode ser uma 'queda': colocar uma peça do bolso em casa vazia.", "Peões não caem na 1ª/8ª fileira.", "Peça promovida volta como peão quando capturada."] },
  { id: "extinction", name: "Xadrez da Extinção", category: "Clássicas", status: "completa", size: "8×8", icon: "🦖", accent: "#84cc16",
    summary: "Extinga qualquer tipo de peça do adversário (ex.: todos os cavalos) para vencer.",
    rules: ["Sem xeque: o rei é capturável como peça comum.", "Perder a última dama, o último cavalo, o último peão… decide a partida.", "Peões podem promover a rei."] },
  { id: "capablanca", name: "Xadrez Capablanca", category: "Tabuleiros", status: "completa", size: "10×8", icon: "🏰", accent: "#c084fc",
    summary: "Tabuleiro 10×8 com Arcebispo (bispo+cavalo) e Chanceler (torre+cavalo).",
    rules: ["Arcebispo (A) = bispo + cavalo; Chanceler (C) = torre + cavalo.", "Rochada move o rei 3 casas.", "Promoção inclui A e C."] },
  { id: "cylinder", name: "Xadrez Cilíndrico", category: "Tabuleiros", status: "completa", size: "8×8 (colunas conectadas)", icon: "🥫", accent: "#2dd4bf",
    summary: "As colunas a e h são vizinhas: peças e capturas dão a volta no tabuleiro.",
    rules: ["Movimentos horizontais e diagonais atravessam a borda.", "Peões capturam 'dando a volta'.", "Todo o resto igual ao clássico."] },
  { id: "giant", name: "Tabuleiro Gigante 12×10", category: "Tabuleiros", status: "experimental", size: "12×10", icon: "🗺️", accent: "#60a5fa",
    summary: "Exército expandido com Arcebispo, Chanceler e duas damas num tabuleiro enorme.",
    rules: ["12 colunas, 10 fileiras.", "Cada lado tem A, C, 2 damas, 3 bispos, 2 cavalos.", "Rochada generalizada."] },
  { id: "losalamos", name: "Mini Xadrez 6×6 (Los Alamos)", category: "Tabuleiros", status: "completa", size: "6×6", icon: "🔬", accent: "#34d399",
    summary: "Primeiro 'xadrez' jogado por computador (1956): sem bispos, rochada nem passo duplo.",
    rules: ["Peças: rei, dama, 2 torres, 2 cavalos, 6 peões.", "Peão avança uma casa; promove a D, T ou C.", "Sem rochada e sem en passant."] },
  { id: "asymmetric", name: "Cavalaria vs Clero", category: "Tabuleiros", status: "experimental", size: "8×8", icon: "⚖️", accent: "#f97316",
    summary: "Tabuleiro assimétrico: Brancas com 4 bispos, Negras com 4 cavalos.",
    rules: ["Brancas: R B B Q K B B R.", "Negras: R N N Q K N N R.", "Regras clássicas completas."] },
  { id: "obstacles", name: "Xadrez com Obstáculos", category: "Originais", status: "experimental", size: "8×8", icon: "🧱", accent: "#94a3b8",
    summary: "Quatro muralhas (b4, d4, e5, g5) bloqueiam peças e caminhos.",
    rules: ["Casas muradas são intransponíveis (nem o cavalo cai nelas).", "Peões não atravessam muros.", "Xeque e mate funcionam normalmente."] },
  { id: "lava", name: "Xadrez com Terrenos: Lava", category: "Originais", status: "experimental", size: "8×8", icon: "🌋", accent: "#dc2626",
    summary: "Casas c4, c5, f4, f5 são lava: qualquer peça que parar ali é destruída.",
    rules: ["Peças (exceto o rei) podem entrar na lava mas são destruídas.", "O rei não pode pisar na lava.", "Capturar na lava remove ambas."] },
  { id: "random", name: "Regras Aleatórias (Caos)", category: "Originais", status: "experimental", size: "variável", icon: "🌀", accent: "#e879f9",
    summary: "Cada partida combina regras sorteadas: 960, Rei da Colina, Três Xeques, Cilindro, Crazyhouse, lava, muros…",
    rules: ["O sorteio é determinístico por semente — compartilhe o código.", "As regras ativas aparecem no painel da partida."] },
];

export const VARIANT_MAP: Record<string, VariantMeta> = Object.fromEntries(VARIANTS.map((v) => [v.id, v]));

function mulberry(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const emptyRows = (w: number, n: number) => Array(n).fill(String(w)).join("/");

export interface CustomSpec {
  name: string;
  w: number;
  h: number;
  setup: string;
  rules: VRules;
  blocked?: string[];
  hazards?: string[];
}

export function encodeCustom(spec: CustomSpec): string {
  return "custom:" + encodeURIComponent(JSON.stringify(spec));
}

export function randomDescription(seed: number): { cfg: VConfig; tags: string[] } {
  const rnd = mulberry(seed);
  const tags: string[] = [];
  const rules: VRules = {};
  let setup = STD;
  let w = 8;
  const blocked: string[] = [];
  const hazards: string[] = [];
  if (rnd() < 0.45) {
    const n = Math.floor(rnd() * 960);
    const back = chess960Back(n);
    setup = `${back}/pppppppp/8/8/8/8/PPPPPPPP/${back.toUpperCase()}`;
    tags.push(`Chess960 #${n}`);
  }
  const mods = ["koth", "threeCheck", "wrap", "crazyhouse", "hazards", "blocked"].sort(() => rnd() - 0.5).slice(0, 2 + (rnd() < 0.4 ? 1 : 0));
  for (const m of mods) {
    if (m === "koth") { rules.koth = true; tags.push("Rei da Colina"); }
    if (m === "threeCheck") { rules.threeCheck = true; tags.push("Três Xeques"); }
    if (m === "wrap") { rules.wrap = true; tags.push("Cilíndrico"); }
    if (m === "crazyhouse") { rules.crazyhouse = true; tags.push("Crazyhouse"); }
    if (m === "hazards") { hazards.push("c4", "f5", "c5", "f4"); tags.push("Lava"); }
    if (m === "blocked") { blocked.push("d4", "e5"); tags.push("Muros"); }
  }
  return { cfg: { id: `random:${seed}`, name: "Caos #" + seed, w, h: 8, setup, rules, blocked, hazards }, tags };
}

export function configFor(id: string): VConfig {
  const [base, arg] = [id.split(":")[0], id.slice(id.indexOf(":") + 1)];
  const mk = (name: string, setup: string, rules: VRules = {}, extra: Partial<VConfig> = {}): VConfig => ({ id, name, w: 8, h: 8, setup, rules, ...extra });
  switch (base) {
    case "chess960": {
      const n = id.includes(":") ? parseInt(arg, 10) % 960 : 518;
      const back = chess960Back(isNaN(n) ? 518 : n);
      return mk("Chess960", `${back}/pppppppp/8/8/8/8/PPPPPPPP/${back.toUpperCase()}`);
    }
    case "koth": return mk("Rei da Colina", STD, { koth: true });
    case "threecheck": return mk("Três Xeques", STD, { threeCheck: true });
    case "atomic": return mk("Atômico", STD, { atomic: true });
    case "horde": return mk("Horda", "rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP", { horde: true });
    case "racing": return mk("Corrida de Reis", "8/8/8/8/8/8/krbnNBRK/qrbnNBRQ", { racing: true, noCastle: true });
    case "antichess": return mk("Antixadrez", STD, { antichess: true });
    case "crazyhouse": return mk("Crazyhouse", STD, { crazyhouse: true });
    case "extinction": return mk("Extinção", STD, { extinction: true });
    case "capablanca": return mk("Capablanca", "rnabqkbcnr/pppppppppp/10/10/10/10/PPPPPPPPPP/RNABQKBCNR", { promoTo: "qrbnac" }, { w: 10 });
    case "cylinder": return mk("Cilíndrico", STD, { wrap: true });
    case "giant": {
      const back = "rnbaqkcqbnbr";
      return mk("Gigante 12×10", `${back}/pppppppppppp/${emptyRows(12, 6)}/PPPPPPPPPPPP/${back.toUpperCase()}`, { promoTo: "qrbnac" }, { w: 12, h: 10 });
    }
    case "losalamos": return mk("Los Alamos 6×6", "rnqknr/pppppp/6/6/PPPPPP/RNQKNR", { noCastle: true, noDouble: true, promoTo: "qrn" }, { w: 6, h: 6 });
    case "asymmetric": return mk("Cavalaria vs Clero", "rnnqknnr/pppppppp/8/8/8/8/PPPPPPPP/RBBQKBBR", {});
    case "obstacles": return mk("Obstáculos", STD, {}, { blocked: ["b4", "d4", "e5", "g5"] });
    case "lava": return mk("Lava", STD, {}, { hazards: ["c4", "f5", "c5", "f4"] });
    case "random": return randomDescription(parseInt(arg, 10) || 1).cfg;
    case "custom": {
      const spec = JSON.parse(decodeURIComponent(arg)) as CustomSpec;
      const w = Math.min(16, Math.max(3, Math.floor(spec.w)));
      const h = Math.min(16, Math.max(3, Math.floor(spec.h)));
      const rules: VRules = {};
      const allowed: (keyof VRules)[] = ["wrap", "noCastle", "noDouble", "antichess", "atomic", "crazyhouse", "koth", "racing", "threeCheck", "extinction", "horde"];
      for (const k of allowed) if (spec.rules?.[k]) (rules[k] as boolean) = true;
      if (typeof spec.rules?.promoTo === "string" && /^[qrbnack]{1,7}$/.test(spec.rules.promoTo)) rules.promoTo = spec.rules.promoTo;
      const okSq = (s: unknown) => typeof s === "string" && /^[a-p](1[0-6]|[1-9])$/.test(s);
      const cl = (arr?: string[]) => (arr || []).filter(okSq).filter((s) => s.charCodeAt(0) - 96 <= w && parseInt(s.slice(1), 10) <= h).slice(0, 64);
      return { id, name: String(spec.name || "Criação").slice(0, 40), w, h, setup: String(spec.setup).slice(0, 400), rules, blocked: cl(spec.blocked), hazards: cl(spec.hazards) };
    }
    default: return mk("Clássico", STD);
  }
}

export function variantTitle(id: string): string {
  const base = id.split(":")[0];
  if (id === "standard") return "Xadrez Clássico";
  if (base === "custom") return configFor(id).name;
  if (base === "random") return "Caos " + id.split(":")[1];
  return VARIANT_MAP[base]?.name ?? id;
}
