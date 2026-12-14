// Conjuntos de peças (SVGs locais em /public/pieces), tabuleiros e cenários.
import { publicAsset } from "@/lib/deployment";
export type PieceMaterial = "wood" | "marble" | "crystal" | "metal" | "ghost" | "fire" | "robot" | "plain" | "gold";
export type PieceType = "k" | "q" | "r" | "b" | "n" | "p";
export type PieceAssetKey = `${"w" | "b"}${"K" | "Q" | "R" | "B" | "N" | "P"}`;
export const PIECE_ASSET_KEYS: readonly PieceAssetKey[] = ["wK", "wQ", "wR", "wB", "wN", "wP", "bK", "bQ", "bR", "bB", "bN", "bP"];

export interface PieceSet {
  id: string;
  name: string;
  dir: string | null; // null = glifos Unicode
  filterW?: string;
  filterB?: string;
  customSvg?: Partial<Record<PieceAssetKey, string>>;
  mat: PieceMaterial;
  license: string;
}
export const PIECE_SETS: PieceSet[] = [
  { id: "cburnett", name: "Staunton Clássico", dir: "cburnett", mat: "plain", license: "Colin M.L. Burnett · GPLv2+" },
  { id: "merida", name: "Merida", dir: "merida", mat: "plain", license: "A. Hernandez Marroquin · GPLv2+" },
  { id: "madeira", name: "Madeira", dir: "cburnett", filterW: "sepia(.75) saturate(1.6) brightness(1.02)", filterB: "sepia(1) saturate(1.5) brightness(.55) hue-rotate(-10deg)", mat: "wood", license: "Derivado de cburnett (GPLv2+)" },
  { id: "marmore", name: "Mármore", dir: "merida", filterW: "contrast(1.05) brightness(1.08) saturate(.2)", filterB: "grayscale(1) contrast(1.4) brightness(.8)", mat: "marble", license: "Derivado de Merida (GPLv2+)" },
  { id: "cristal", name: "Cristal", dir: "cburnett", filterW: "hue-rotate(160deg) saturate(2.2) brightness(1.25) opacity(.85) drop-shadow(0 0 5px #67e8f9)", filterB: "hue-rotate(250deg) saturate(2.5) brightness(.9) opacity(.88) drop-shadow(0 0 5px #a78bfa)", mat: "crystal", license: "Derivado de cburnett (GPLv2+)" },
  { id: "metal", name: "Metal", dir: "spatial", filterW: "grayscale(1) contrast(1.2) brightness(1.25)", filterB: "grayscale(1) contrast(1.3) brightness(.7)", mat: "metal", license: "Maurizio Monge · MIT" },
  { id: "fantasy", name: "Fantasia", dir: "fantasy", mat: "gold", license: "Maurizio Monge · MIT" },
  { id: "celtic", name: "Medieval Celta", dir: "celtic", mat: "wood", license: "Maurizio Monge · MIT" },
  { id: "spatial", name: "Futurista", dir: "spatial", filterW: "drop-shadow(0 0 4px #22d3ee)", filterB: "drop-shadow(0 0 4px #f0abfc)", mat: "robot", license: "Maurizio Monge · MIT" },
  { id: "minimal", name: "Minimalista", dir: "rhosgfx", mat: "plain", license: "RhosGFX · CC0" },
  { id: "chessnut", name: "Chessnut", dir: "chessnut", mat: "plain", license: "Alexis Luengas · Apache-2.0" },
  { id: "alpha", name: "Alpha", dir: "alpha", mat: "plain", license: "Lichess Lila · AGPL-3.0 (ver licença em /pieces)" },
  { id: "papercut", name: "Papercut", dir: "papercut", mat: "wood", license: "Nikoichu / Lichess Lila · AGPL-3.0 (ver licença em /pieces)" },
  { id: "fantasmas", name: "Fantasmas", dir: "celtic", filterW: "grayscale(1) brightness(1.5) opacity(.72) drop-shadow(0 0 7px #e0f2fe)", filterB: "grayscale(1) brightness(.5) opacity(.78) drop-shadow(0 0 7px #7c3aed)", mat: "ghost", license: "Derivado de Celtic (MIT)" },
  { id: "elementais", name: "Elementais (Gelo × Fogo)", dir: "fantasy", filterW: "hue-rotate(150deg) saturate(1.8) brightness(1.15) drop-shadow(0 0 5px #38bdf8)", filterB: "hue-rotate(-40deg) saturate(2.4) brightness(.9) drop-shadow(0 0 5px #f97316)", mat: "fire", license: "Derivado de Fantasy (MIT)" },
  { id: "roboticos", name: "Robóticos", dir: "spatial", filterW: "hue-rotate(80deg) saturate(2.4) brightness(1.1)", filterB: "hue-rotate(300deg) saturate(2.2) brightness(.8)", mat: "robot", license: "Derivado de Spatial (MIT)" },
  { id: "glifos", name: "Glifos Unicode (ultraleve)", dir: null, mat: "plain", license: "Unicode — sem imagens" },
];
export const PIECE_SET_MAP = Object.fromEntries(PIECE_SETS.map((p) => [p.id, p])) as Record<string, PieceSet>;

export const PIECE_FINISHES = [
  { id: "natural", name: "Natural", whiteFilter: undefined, blackFilter: undefined },
  { id: "ivory", name: "Marfim", whiteFilter: "sepia(.16) saturate(.75) brightness(1.08)", blackFilter: "sepia(.3) saturate(.8) brightness(.72)" },
  { id: "wood", name: "Madeira", whiteFilter: "sepia(.75) saturate(1.6) brightness(1.02)", blackFilter: "sepia(1) saturate(1.5) brightness(.55) hue-rotate(-10deg)" },
  { id: "ice", name: "Gelo", whiteFilter: "hue-rotate(155deg) saturate(1.5) brightness(1.14) drop-shadow(0 0 4px #38bdf8)", blackFilter: "hue-rotate(205deg) saturate(1.7) brightness(.78) drop-shadow(0 0 4px #818cf8)" },
  { id: "jade", name: "Jade", whiteFilter: "hue-rotate(85deg) saturate(1.2) brightness(1.03)", blackFilter: "hue-rotate(90deg) saturate(1.8) brightness(.62)" },
  { id: "gold", name: "Dourado", whiteFilter: "sepia(1) saturate(1.65) brightness(1.08)", blackFilter: "sepia(.9) saturate(1.55) brightness(.62)" },
  { id: "rose", name: "Rosa", whiteFilter: "hue-rotate(300deg) saturate(1.35) brightness(1.08)", blackFilter: "hue-rotate(315deg) saturate(1.65) brightness(.68)" },
  { id: "neon", name: "Neon", whiteFilter: "saturate(1.35) drop-shadow(0 0 5px #67e8f9)", blackFilter: "saturate(1.7) drop-shadow(0 0 5px #c084fc)" },
] as const;
export type PieceFinishId = (typeof PIECE_FINISHES)[number]["id"];
export interface CustomPieceSet {
  id: string;
  name: string;
  baseSetId: string;
  whiteFinish: PieceFinishId;
  blackFinish: PieceFinishId;
  material: PieceMaterial;
  customSvg?: Partial<Record<PieceAssetKey, string>>;
}
export function resolvePieceSet(id: string, customSets: CustomPieceSet[] = []): PieceSet {
  const builtin = PIECE_SET_MAP[id];
  if (builtin) return builtin;
  const custom = customSets.find((set) => set.id === id);
  if (!custom) return PIECE_SET_MAP.cburnett;
  const base = PIECE_SET_MAP[custom.baseSetId] ?? PIECE_SET_MAP.cburnett;
  const white = PIECE_FINISHES.find((finish) => finish.id === custom.whiteFinish);
  const black = PIECE_FINISHES.find((finish) => finish.id === custom.blackFinish);
  return {
    ...base,
    id: custom.id,
    name: custom.name,
    filterW: white?.whiteFilter ?? base.filterW,
    filterB: black?.blackFilter ?? base.filterB,
    customSvg: custom.customSvg,
    mat: custom.material,
    license: `Personalizado · base: ${base.name} (${base.license})`,
  };
}

export const GLYPH: Record<string, string> = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟", a: "♝", c: "♜" };
export const PIECE_NAMES: Record<string, string> = { k: "Rei", q: "Dama", r: "Torre", b: "Bispo", n: "Cavalo", p: "Peão", a: "Arcebispo", c: "Chanceler" };

export interface BoardTheme { id: string; name: string; light: string; dark: string; frame: string; coord: string }
export const BOARD_THEMES: BoardTheme[] = [
  { id: "classico", name: "Verde Clássico", light: "#eeeed2", dark: "#769656", frame: "#2f3b25", coord: "#4b6a37" },
  { id: "madeira", name: "Madeira", light: "#f0d9b5", dark: "#b58863", frame: "#3b2a1e", coord: "#7a4f2f" },
  { id: "marmore", name: "Mármore", light: "#e8e8ee", dark: "#8d93a5", frame: "#2a2c36", coord: "#5d6276" },
  { id: "azul", name: "Oceano", light: "#dee3e6", dark: "#6a8caf", frame: "#1b2c3d", coord: "#3f6286" },
  { id: "rosa", name: "Sakura", light: "#fde4ea", dark: "#d98aa4", frame: "#4a1f31", coord: "#a35272" },
  { id: "cristal", name: "Cristal", light: "#cffafe", dark: "#38a3c8", frame: "#083344", coord: "#0e7490" },
  { id: "metal", name: "Aço", light: "#c9ced6", dark: "#5c6370", frame: "#16181d", coord: "#3b414d" },
  { id: "neon", name: "Neon Cyber", light: "#2a2150", dark: "#120d2e", frame: "#06030f", coord: "#e879f9" },
  { id: "papiro", name: "Papiro", light: "#f4e4bc", dark: "#c19a57", frame: "#43310f", coord: "#8c6a2a" },
  { id: "gelo", name: "Gelo", light: "#f0fbff", dark: "#8fb8d8", frame: "#10283a", coord: "#4e86ab" },
  { id: "vulcao", name: "Vulcão", light: "#6b4a42", dark: "#2c1410", frame: "#120503", coord: "#ff7a3d" },
  { id: "sombrio", name: "Sombrio", light: "#4a4a58", dark: "#22222c", frame: "#0a0a0f", coord: "#9a9ab5" },
];
export const BOARD_MAP = Object.fromEntries(BOARD_THEMES.map((b) => [b.id, b]));

export interface Scenario {
  id: string;
  name: string;
  group: "Arena" | "Campanha" | "Especial";
  desc: string;
  bg: string; // CSS background
  accent: string;
  board: string;
  pieces: string;
  sky: string; // cor 3D do céu/névoa
  floor: string;
  light: string;
  glow?: string;
}
export const SCENARIOS: Scenario[] = [
  { id: "minimalista", name: "Minimalista", group: "Arena", desc: "Foco total no jogo: fundo limpo e escuro.", bg: "radial-gradient(ellipse at 50% 0%, #1b2030 0%, #0b0d14 70%)", accent: "#f5b942", board: "classico", pieces: "cburnett", sky: "#0e1018", floor: "#151824", light: "#ffffff" },
  { id: "medieval", name: "Medieval", group: "Campanha", desc: "Salão de pedra e tochas.", bg: "linear-gradient(180deg,#2b1d12 0%,#120a05 100%), radial-gradient(circle at 20% 10%,#ff9a3c55,transparent 40%)", accent: "#d08a3c", board: "madeira", pieces: "celtic", sky: "#1a1008", floor: "#2c1c10", light: "#ffcf8a", glow: "#ff8a2b" },
  { id: "castelo", name: "Castelo", group: "Arena", desc: "Torres altas sob céu tempestuoso.", bg: "linear-gradient(180deg,#3a4458 0%,#1b202c 70%)", accent: "#a5b4cf", board: "marmore", pieces: "merida", sky: "#2a3140", floor: "#1d222e", light: "#dfe8ff" },
  { id: "fantasia", name: "Fantasia", group: "Campanha", desc: "Um reino de nuvens e magia.", bg: "linear-gradient(160deg,#35205e 0%,#6a3a8c 45%,#f08fb3 100%)", accent: "#f0abfc", board: "rosa", pieces: "fantasy", sky: "#3a2468", floor: "#4a2c78", light: "#ffd9ff", glow: "#e879f9" },
  { id: "floresta", name: "Floresta Mágica", group: "Campanha", desc: "Vaga-lumes e musgo sob a luz da lua.", bg: "radial-gradient(circle at 70% 20%,#a7f3d033,transparent 35%), linear-gradient(180deg,#0f2b1e,#06130d)", accent: "#4ade80", board: "classico", pieces: "fantasy", sky: "#08190f", floor: "#0f2a1a", light: "#c6ffd8", glow: "#4ade80" },
  { id: "cyberpunk", name: "Cyberpunk", group: "Arena", desc: "Neon, chuva e arranha-céus.", bg: "linear-gradient(180deg,#0d0221 0%,#1b0a45 60%,#3a0a5e 100%)", accent: "#f0abfc", board: "neon", pieces: "spatial", sky: "#0d0221", floor: "#140533", light: "#ff4df0", glow: "#22d3ee" },
  { id: "futurista", name: "Futurista", group: "Arena", desc: "Laboratório branco e ciano.", bg: "linear-gradient(180deg,#0a2a3a,#04121a)", accent: "#22d3ee", board: "azul", pieces: "roboticos", sky: "#06202c", floor: "#0b3144", light: "#baf3ff", glow: "#22d3ee" },
  { id: "espacial", name: "Espacial", group: "Especial", desc: "Estações em órbita e estrelas.", bg: "radial-gradient(circle at 80% 15%,#6d28d9aa,transparent 30%), radial-gradient(#fff 1px,transparent 1px) 0 0/40px 40px, #05050f", accent: "#a78bfa", board: "sombrio", pieces: "spatial", sky: "#03030a", floor: "#0a0a1c", light: "#c7d2fe", glow: "#818cf8" },
  { id: "submarino", name: "Submarino", group: "Especial", desc: "Ruínas no fundo do oceano.", bg: "linear-gradient(180deg,#06485e 0%,#021c2b 100%)", accent: "#2dd4bf", board: "cristal", pieces: "cristal", sky: "#04384c", floor: "#07465e", light: "#9ff4ff", glow: "#2dd4bf" },
  { id: "egipcio", name: "Egípcio", group: "Campanha", desc: "Templo dourado sob o sol do deserto.", bg: "linear-gradient(180deg,#f2c56b 0%,#a8691d 60%,#3b2208 100%)", accent: "#fbbf24", board: "papiro", pieces: "fantasy", sky: "#c98e3a", floor: "#8a5a1b", light: "#fff1c9" },
  { id: "vulcanico", name: "Vulcânico", group: "Especial", desc: "Rios de lava e cinzas.", bg: "linear-gradient(180deg,#2b0a05 0%,#120302 60%,#7a1d05 100%)", accent: "#fb923c", board: "vulcao", pieces: "elementais", sky: "#1c0602", floor: "#2a0d06", light: "#ff8a4d", glow: "#ff5a1f" },
  { id: "gelo", name: "Gelo", group: "Especial", desc: "Caverna de cristais congelados.", bg: "linear-gradient(180deg,#cdeeff 0%,#7fb9de 60%,#2a5d84 100%)", accent: "#38bdf8", board: "gelo", pieces: "elementais", sky: "#a9d8f2", floor: "#6aa6cb", light: "#ffffff", glow: "#7dd3fc" },
  { id: "deserto", name: "Deserto", group: "Campanha", desc: "Dunas e céu aberto.", bg: "linear-gradient(180deg,#8ecbf0 0%,#f6dca0 55%,#d8a35a 100%)", accent: "#f59e0b", board: "papiro", pieces: "madeira", sky: "#9fd0ee", floor: "#d9a85e", light: "#fff4d6" },
  { id: "oriental", name: "Oriental", group: "Arena", desc: "Jardim zen e lanternas.", bg: "radial-gradient(circle at 30% 20%,#ff8a8a33,transparent 35%), linear-gradient(180deg,#2a1218,#0f0508)", accent: "#fb7185", board: "rosa", pieces: "madeira", sky: "#1c0a10", floor: "#2a1218", light: "#ffc9c9", glow: "#fb7185" },
  { id: "sombrio", name: "Sombrio", group: "Especial", desc: "Cripta assombrada por fantasmas.", bg: "radial-gradient(circle at 50% 100%,#3b1d5a55,transparent 50%), linear-gradient(180deg,#0b0710,#020104)", accent: "#a78bfa", board: "sombrio", pieces: "fantasmas", sky: "#060309", floor: "#0e0914", light: "#b9a6ff", glow: "#7c3aed" },
  { id: "cristalino", name: "Cristalino", group: "Arena", desc: "Gemas luminosas e reflexos.", bg: "linear-gradient(135deg,#0f2a4a 0%,#2b7a9a 50%,#b7f0ff 100%)", accent: "#67e8f9", board: "cristal", pieces: "cristal", sky: "#0f3a58", floor: "#14506f", light: "#d5fbff", glow: "#67e8f9" },
  { id: "luxuoso", name: "Luxuoso", group: "Arena", desc: "Salão dourado de mármore negro.", bg: "radial-gradient(circle at 50% 0%,#8a6a1f55,transparent 55%), linear-gradient(180deg,#14110a,#050403)", accent: "#fbbf24", board: "marmore", pieces: "marmore", sky: "#0d0a05", floor: "#1b160c", light: "#ffe7a3", glow: "#fbbf24" },
];
export const SCENARIO_MAP = Object.fromEntries(SCENARIOS.map((s) => [s.id, s])) as Record<string, Scenario>;

export interface AppColors {
  bg: string;
  panel: string;
  panel2: string;
  text: string;
  muted: string;
  border: string;
  accent: string;
}
export type ThemeFont = "system" | "serif" | "mono";
export interface ProductTheme {
  id: string;
  name: string;
  description: string;
  mode: "dark" | "light";
  colors: AppColors;
  board: BoardTheme;
  pieceSet: string;
  scenario: string;
  font: ThemeFont;
  radius: number;
}

const appTheme = (
  id: string,
  name: string,
  description: string,
  mode: ProductTheme["mode"],
  colors: AppColors,
  boardId: string,
  pieceSet: string,
  scenario: string,
  font: ThemeFont = "system",
  radius = 16,
): ProductTheme => ({
  id,
  name,
  description,
  mode,
  colors,
  board: BOARD_MAP[boardId] ?? BOARD_MAP.classico,
  pieceSet,
  scenario,
  font,
  radius,
});

export const APP_THEMES: ProductTheme[] = [
  appTheme("ultimate", "Ultimate Original", "A identidade original: carvão, dourado e verde clássico.", "dark", {
    bg: "#0b0d14", panel: "#141826", panel2: "#1b2133", text: "#e8ebf5", muted: "#9aa3bd", border: "#30364a", accent: "#f5b942",
  }, "classico", "cburnett", "minimalista"),
  appTheme("competitive", "Verde competitivo", "Contraste de arena e verde vivo, inspirado na leitura rápida do Chess.com sem copiar marca ou ativos.", "dark", {
    bg: "#111916", panel: "#19241e", panel2: "#222f27", text: "#edf5ef", muted: "#a0b3a7", border: "#35453a", accent: "#83b64b",
  }, "classico", "chessnut", "minimalista", "system", 14),
  appTheme("lichess-inspired", "Verde minimalista", "Referência à linguagem enxuta e verde do Lichess, mantendo identidade própria e sem reproduzir ativos.", "dark", {
    bg: "#171a18", panel: "#202522", panel2: "#2a302c", text: "#eff2ee", muted: "#abb4ad", border: "#3a423c", accent: "#a3c98a",
  }, "classico", "merida", "minimalista", "system", 12),
  appTheme("wood-classic", "Madeira clássica", "Tons de nogueira, marfim e tipografia serifada para uma sala de jogo acolhedora.", "dark", {
    bg: "#1a130d", panel: "#251a12", panel2: "#302219", text: "#f2e4d1", muted: "#bea98c", border: "#4a3424", accent: "#d8a866",
  }, "madeira", "madeira", "medieval", "serif", 16),
  appTheme("professional", "Minimalista profissional", "Interface clara e sóbria, com hierarquia limpa e superfícies planas.", "light", {
    bg: "#f0f3f5", panel: "#ffffff", panel2: "#e8edf0", text: "#202b33", muted: "#63727c", border: "#d2dce1", accent: "#25637a",
  }, "marmore", "minimal", "minimalista", "system", 12),
  appTheme("premium", "Obsidiana premium", "Azul-escuro, dourado controlado e acabamento refinado para sessões longas.", "dark", {
    bg: "#0c1019", panel: "#141b28", panel2: "#1c2636", text: "#edf0f8", muted: "#a2abc0", border: "#303b50", accent: "#d9b76e",
  }, "marmore", "metal", "luxuoso", "serif", 18),
];
export const APP_THEME_MAP = Object.fromEntries(APP_THEMES.map((theme) => [theme.id, theme])) as Record<string, ProductTheme>;
export const DARK_APP_COLORS: AppColors = APP_THEMES[0].colors;
export const LIGHT_APP_COLORS: AppColors = APP_THEMES.find((theme) => theme.mode === "light")!.colors;
export const resolveAppTheme = (id: string, customThemes: ProductTheme[] = []) => customThemes.find((theme) => theme.id === id) ?? APP_THEME_MAP[id] ?? APP_THEMES[0];
export function resolveBoardTheme(id: string, customThemes: ProductTheme[] = []): BoardTheme {
  return customThemes.find((theme) => theme.board.id === id)?.board ?? BOARD_MAP[id] ?? BOARD_MAP.classico;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const PIECE_ASSET_KEY_SET = new Set<string>(PIECE_ASSET_KEYS);
const SVG_DATA_PREFIX = "data:image/svg+xml;base64,";
function isCustomSvgMap(value: unknown): value is Partial<Record<PieceAssetKey, string>> {
  if (!isRecord(value)) return false;
  let total = 0;
  const entries = Object.entries(value);
  return entries.length > 0 && entries.length <= PIECE_ASSET_KEYS.length && entries.every(([key, src]) => {
    if (!PIECE_ASSET_KEY_SET.has(key) || typeof src !== "string" || !src.startsWith(SVG_DATA_PREFIX) || src.length > 17_000) return false;
    const encoded = src.slice(SVG_DATA_PREFIX.length);
    if (!encoded || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) return false;
    total += src.length;
    return total <= 120_000;
  });
}
export const isHexColor = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
export function contrastText(hex: string): "#111318" | "#ffffff" {
  const color = isHexColor(hex) ? hex : "#f5b942";
  const channels = [1, 3, 5].map((offset) => parseInt(color.slice(offset, offset + 2), 16) / 255).map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  return luminance > 0.179 ? "#111318" : "#ffffff";
}
export function isProductTheme(value: unknown): value is ProductTheme {
  if (!isRecord(value) || !isRecord(value.colors) || !isRecord(value.board)) return false;
  const colors = value.colors;
  const board = value.board;
  return typeof value.id === "string" && /^[a-z0-9_-]{1,80}$/i.test(value.id)
    && typeof value.name === "string" && value.name.trim().length > 0 && value.name.length <= 36
    && typeof value.description === "string" && value.description.length <= 120
    && (value.mode === "dark" || value.mode === "light")
    && ["bg", "panel", "panel2", "text", "muted", "border", "accent"].every((key) => isHexColor(colors[key]))
    && typeof board.id === "string" && /^[a-z0-9_-]{1,100}$/i.test(board.id)
    && typeof board.name === "string" && board.name.length <= 60
    && ["light", "dark", "frame", "coord"].every((key) => isHexColor(board[key]))
    && typeof value.pieceSet === "string" && value.pieceSet.length <= 100
    && typeof value.scenario === "string" && value.scenario.length <= 80
    && (value.font === "system" || value.font === "serif" || value.font === "mono")
    && typeof value.radius === "number" && Number.isFinite(value.radius) && value.radius >= 8 && value.radius <= 24;
}
export function isCustomPieceSet(value: unknown): value is CustomPieceSet {
  if (!isRecord(value)) return false;
  return typeof value.id === "string" && /^custom-piece-[a-z0-9_-]{1,80}$/i.test(value.id)
    && typeof value.name === "string" && value.name.trim().length > 0 && value.name.length <= 32
    && typeof value.baseSetId === "string" && !!PIECE_SET_MAP[value.baseSetId]
    && PIECE_FINISHES.some((finish) => finish.id === value.whiteFinish)
    && PIECE_FINISHES.some((finish) => finish.id === value.blackFinish)
    && (value.customSvg === undefined || isCustomSvgMap(value.customSvg))
    && ["wood", "marble", "crystal", "metal", "ghost", "fire", "robot", "plain", "gold"].includes(String(value.material));
}

export const pieceSrc = (set: PieceSet, c: "w" | "b", t: string): string => {
  const key = `${c}${t === "a" ? "B" : t === "c" ? "R" : t.toUpperCase()}` as PieceAssetKey;
  return set.customSvg?.[key] ?? (set.dir ? publicAsset(`/pieces/${set.dir}/${key}.svg`) : "");
};
