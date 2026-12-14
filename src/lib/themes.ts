// Conjuntos de peças (SVGs locais em /public/pieces), tabuleiros e cenários.
export interface PieceSet {
  id: string;
  name: string;
  dir: string | null; // null = glifos Unicode
  filterW?: string;
  filterB?: string;
  mat: "wood" | "marble" | "crystal" | "metal" | "ghost" | "fire" | "robot" | "plain" | "gold";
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
  { id: "fantasmas", name: "Fantasmas", dir: "celtic", filterW: "grayscale(1) brightness(1.5) opacity(.72) drop-shadow(0 0 7px #e0f2fe)", filterB: "grayscale(1) brightness(.5) opacity(.78) drop-shadow(0 0 7px #7c3aed)", mat: "ghost", license: "Derivado de Celtic (MIT)" },
  { id: "elementais", name: "Elementais (Gelo × Fogo)", dir: "fantasy", filterW: "hue-rotate(150deg) saturate(1.8) brightness(1.15) drop-shadow(0 0 5px #38bdf8)", filterB: "hue-rotate(-40deg) saturate(2.4) brightness(.9) drop-shadow(0 0 5px #f97316)", mat: "fire", license: "Derivado de Fantasy (MIT)" },
  { id: "roboticos", name: "Robóticos", dir: "spatial", filterW: "hue-rotate(80deg) saturate(2.4) brightness(1.1)", filterB: "hue-rotate(300deg) saturate(2.2) brightness(.8)", mat: "robot", license: "Derivado de Spatial (MIT)" },
  { id: "glifos", name: "Glifos Unicode (ultraleve)", dir: null, mat: "plain", license: "Unicode — sem imagens" },
];
export const PIECE_SET_MAP = Object.fromEntries(PIECE_SETS.map((p) => [p.id, p]));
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
export const SCENARIO_MAP = Object.fromEntries(SCENARIOS.map((s) => [s.id, s]));

export const pieceSrc = (set: PieceSet, c: "w" | "b", t: string) => `/pieces/${set.dir}/${c}${t === "a" ? "B" : t === "c" ? "R" : t.toUpperCase()}.svg`;
