"use client";
import { useMemo, useRef, useState, type ChangeEvent, type CSSProperties } from "react";
import Board2D, { PieceImg } from "@/components/Board2D";
import {
  APP_THEMES,
  BOARD_THEMES,
  PIECE_ASSET_KEYS,
  PIECE_FINISHES,
  PIECE_NAMES,
  PIECE_SETS,
  SCENARIOS,
  contrastText,
  isCustomPieceSet,
  isHexColor,
  isProductTheme,
  resolveAppTheme,
  resolveBoardTheme,
  resolvePieceSet,
  type CustomPieceSet,
  type PieceAssetKey,
  type PieceFinishId,
  type PieceMaterial,
  type PieceType,
  type ProductTheme,
  type ThemeFont,
} from "@/lib/themes";
import { DEFAULT_SETTINGS, useCustomOpponents, useSettings, type Settings } from "@/lib/store";
import { makeGame } from "@/lib/game";
import { PERSONAS } from "@/lib/engines";
import { VARIANTS } from "@/lib/variants";
import { playSound } from "@/lib/sound";

const sample = makeGame("standard", "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4").pieces();
const ACCENTS = ["#f5b942", "#83b64b", "#25637a", "#38bdf8", "#f472b6", "#4ade80", "#a78bfa", "#fb923c"];
const FONT_STACKS: Record<ThemeFont, string> = {
  system: 'ui-sans-serif, system-ui, "Segoe UI", Roboto, sans-serif',
  serif: 'ui-serif, Georgia, Cambria, "Times New Roman", serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
};
const MATERIAL_OPTIONS: [PieceMaterial, string][] = [
  ["plain", "Clássico"], ["wood", "Madeira"], ["marble", "Mármore"], ["crystal", "Cristal"], ["metal", "Metal"],
  ["gold", "Dourado"], ["ghost", "Fantasma"], ["fire", "Elemental"], ["robot", "Tecnológico"],
];
const PIECE_ARTWORK = PIECE_ASSET_KEYS.map((key) => ({
  key,
  color: key[0] as "w" | "b",
  type: key[1].toLowerCase() as PieceType,
}));

type TabId = "themes" | "theme-builder" | "pieces" | "preferences";
interface ThemeDraft {
  name: string;
  description: string;
  mode: "dark" | "light";
  bg: string;
  panel: string;
  panel2: string;
  text: string;
  muted: string;
  border: string;
  accent: string;
  boardName: string;
  boardLight: string;
  boardDark: string;
  boardFrame: string;
  boardCoord: string;
  pieceSet: string;
  scenario: string;
  font: ThemeFont;
  radius: number;
}
type PieceDraft = Omit<CustomPieceSet, "id">;
const MAX_CUSTOM_PIECE_SETS = 30;
const MAX_STORED_PIECE_ARTWORK = 512_000;
const pieceArtworkSize = (set: Pick<CustomPieceSet, "customSvg">) => Object.values(set.customSvg ?? {}).reduce((total, dataUri) => total + dataUri.length, 0);
const storedPieceArtworkSize = (sets: CustomPieceSet[]) => sets.reduce((total, set) => total + pieceArtworkSize(set), 0);

const randomId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const draftFromTheme = (theme: ProductTheme): ThemeDraft => ({
  name: theme.name,
  description: theme.description,
  mode: theme.mode,
  bg: theme.colors.bg,
  panel: theme.colors.panel,
  panel2: theme.colors.panel2,
  text: theme.colors.text,
  muted: theme.colors.muted,
  border: theme.colors.border,
  accent: theme.colors.accent,
  boardName: theme.board.name,
  boardLight: theme.board.light,
  boardDark: theme.board.dark,
  boardFrame: theme.board.frame,
  boardCoord: theme.board.coord,
  pieceSet: theme.pieceSet,
  scenario: theme.scenario,
  font: theme.font,
  radius: theme.radius,
});
const themeFromDraft = (draft: ThemeDraft, id: string): ProductTheme => ({
  id,
  name: draft.name.trim(),
  description: draft.description.trim(),
  mode: draft.mode,
  colors: {
    bg: draft.bg, panel: draft.panel, panel2: draft.panel2, text: draft.text,
    muted: draft.muted, border: draft.border, accent: draft.accent,
  },
  board: {
    id: `custom-board-${id}`,
    name: draft.boardName.trim() || `${draft.name.trim()} · Tabuleiro`,
    light: draft.boardLight,
    dark: draft.boardDark,
    frame: draft.boardFrame,
    coord: draft.boardCoord,
  },
  pieceSet: draft.pieceSet,
  scenario: draft.scenario,
  font: draft.font,
  radius: draft.radius,
});
const objectValue = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const SVG_DATA_PREFIX = "data:image/svg+xml;base64,";
const SVG_TAGS = new Set(["svg", "g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon", "defs", "lineargradient", "radialgradient", "stop", "clippath"]);
const SVG_ATTRIBUTES = new Set([
  "xmlns", "viewBox", "width", "height", "fill", "fill-rule", "fill-opacity", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-miterlimit", "stroke-dasharray", "stroke-dashoffset", "stroke-opacity", "opacity", "transform", "d", "cx", "cy", "r", "rx", "ry", "x", "y", "x1", "x2", "y1", "y2", "points", "offset", "stop-color", "stop-opacity", "gradientUnits", "gradientTransform", "spreadMethod", "id", "clip-path", "clip-rule", "preserveAspectRatio",
]);
function sanitizeSvg(raw: string) {
  if (new TextEncoder().encode(raw).length > 12_000) throw new Error("Cada SVG deve ter no máximo 12 KB.");
  if (/<!DOCTYPE|<!ENTITY/i.test(raw)) throw new Error("Declarações de documento e entidades XML não são aceitas.");
  const document = new DOMParser().parseFromString(raw, "image/svg+xml");
  const root = document.documentElement;
  if (document.querySelector("parsererror") || root.localName.toLowerCase() !== "svg" || (root.namespaceURI && root.namespaceURI !== SVG_NAMESPACE)) throw new Error("O arquivo não é um SVG válido.");
  const colors = new Set(["fill", "stroke", "stop-color"]);
  const numeric = /^[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?(?:px|pt|pc|mm|cm|in|%)?$/i;
  const safeColor = /^(?:none|currentColor|transparent|#[\da-f]{3,8}|[a-z]+|rgb[a]?\([\d.,%\s]+\)|url\(#[\w.-]+\))$/i;
  const clean = (element: Element) => {
    for (const child of Array.from(element.children)) {
      if (!SVG_TAGS.has(child.localName.toLowerCase()) || (child.namespaceURI && child.namespaceURI !== SVG_NAMESPACE)) child.remove();
      else clean(child);
    }
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name;
      const value = attribute.value.trim();
      let valid = SVG_ATTRIBUTES.has(name);
      if (name === "xmlns") valid = value === SVG_NAMESPACE;
      else if (name === "id") valid = /^[a-zA-Z_][\w.-]{0,80}$/.test(value);
      else if (colors.has(name)) valid = safeColor.test(value);
      else if (name === "clip-path") valid = /^url\(#[\w.-]+\)$/i.test(value);
      else if (["width", "height", "x", "y", "x1", "x2", "y1", "y2", "cx", "cy", "r", "rx", "ry", "offset", "opacity", "fill-opacity", "stroke-opacity", "stop-opacity", "stroke-width", "stroke-miterlimit"].includes(name)) valid = numeric.test(value);
      else if (name === "viewBox" || name === "stroke-dasharray" || name === "stroke-dashoffset") valid = /^[\d.,+\-\s]+$/.test(value);
      else if (name === "d" || name === "points") valid = /^[a-zA-Z\d.,+\-\s]+$/.test(value);
      else if (name === "transform" || name === "gradientTransform") valid = /^[a-zA-Z\d(),.+%\-\s]+$/.test(value);
      else if (name === "gradientUnits" || name === "spreadMethod" || name === "fill-rule" || name === "clip-rule" || name === "stroke-linecap" || name === "stroke-linejoin" || name === "preserveAspectRatio") valid = /^[a-zA-Z\d\s,.-]+$/.test(value);
      if (!valid || (name !== "xmlns" && /javascript:|data:text\/html|https?:\/\/|file:/i.test(value))) element.removeAttribute(name);
    }
  };
  clean(root);
  if (!root.querySelector("path,circle,ellipse,rect,line,polyline,polygon")) throw new Error("O SVG precisa conter ao menos uma forma vetorial.");
  root.setAttribute("xmlns", SVG_NAMESPACE);
  const sanitized = new XMLSerializer().serializeToString(root);
  if (new TextEncoder().encode(sanitized).length > 12_000) throw new Error("O SVG sanitizado ultrapassou 12 KB.");
  return sanitized;
}
function svgDataUri(svg: string) {
  const bytes = new TextEncoder().encode(svg);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `${SVG_DATA_PREFIX}${btoa(binary)}`;
}
function decodeSvgDataUri(dataUri: string) {
  const binary = atob(dataUri.slice(SVG_DATA_PREFIX.length));
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}
function sanitizeImportedPieceSet(set: CustomPieceSet): CustomPieceSet {
  if (!set.customSvg) return set;
  const customSvg = Object.fromEntries(Object.entries(set.customSvg).map(([key, dataUri]) => [key, svgDataUri(sanitizeSvg(decodeSvgDataUri(dataUri)))])) as Partial<Record<PieceAssetKey, string>>;
  const sanitized = { ...set, customSvg };
  if (!isCustomPieceSet(sanitized)) throw new Error("A arte SVG ultrapassa os limites aceitos após a limpeza.");
  return sanitized;
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--panel2)]/55 px-3 py-2 text-sm">
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
    </label>
  );
}

function PieceStrip({ set }: { set: ReturnType<typeof resolvePieceSet> }) {
  return (
    <div className="grid grid-cols-6 gap-1">
      {(["k", "q", "r", "b", "n", "p"] as const).map((piece, index) => (
        <div key={piece} className={`grid aspect-square place-items-center rounded-lg ${index % 2 ? "bg-white/5" : "bg-black/10"}`}>
          <div className="h-[88%] w-[88%]"><PieceImg t={piece} c={index % 2 ? "b" : "w"} set={set} size="30px" /></div>
        </div>
      ))}
    </div>
  );
}

function BoardSwatch({ light, dark, frame }: { light: string; dark: string; frame?: string }) {
  return (
    <div className="grid aspect-square grid-cols-4 overflow-hidden rounded-lg border" style={{ background: frame, borderColor: frame, padding: 3 }}>
      {Array.from({ length: 16 }, (_, i) => <span key={i} style={{ background: (Math.floor(i / 4) + i % 4) % 2 ? dark : light }} />)}
    </div>
  );
}

export default function Customize() {
  const [s, setS] = useSettings();
  const [customOpponents] = useCustomOpponents();
  const [tab, setTab] = useState<TabId>("themes");
  const [notice, setNotice] = useState("");
  const [editingThemeId, setEditingThemeId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ThemeDraft>(() => draftFromTheme(APP_THEMES[0]));
  const [editingPieceId, setEditingPieceId] = useState<string | null>(null);
  const [pieceDraft, setPieceDraft] = useState<PieceDraft>({
    name: "Minha coleção", baseSetId: "cburnett", whiteFinish: "natural", blackFinish: "natural", material: "wood",
  });
  const themeFileRef = useRef<HTMLInputElement>(null);
  const pieceFileRef = useRef<HTMLInputElement>(null);

  const activeTheme = resolveAppTheme(s.appTheme, s.customThemes);
  const savedThemes = [...APP_THEMES, ...s.customThemes];
  const boardThemes = [...BOARD_THEMES, ...s.customThemes.map((theme) => theme.board).filter((board) => !BOARD_THEMES.some((preset) => preset.id === board.id))];
  const currentBoard = resolveBoardTheme(s.boardTheme, s.customThemes);
  const currentPieceSet = resolvePieceSet(s.pieceSet, s.customPieceSets);
  const previewTheme = useMemo(() => themeFromDraft(draft, "draft-preview"), [draft]);
  const previewSettings: Settings = {
    ...s,
    appTheme: previewTheme.id,
    accent: previewTheme.colors.accent,
    boardTheme: previewTheme.board.id,
    pieceSet: previewTheme.pieceSet,
    scenario: previewTheme.scenario,
    customThemes: [...s.customThemes.filter((theme) => theme.id !== previewTheme.id), previewTheme],
  };
  const piecePreview = useMemo(() => {
    const preview: CustomPieceSet = { ...pieceDraft, id: "custom-piece-preview" };
    return resolvePieceSet(preview.id, [preview]);
  }, [pieceDraft]);

  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    setS((previous) => ({ ...previous, [key]: value }));
  }
  function applyTheme(theme: ProductTheme) {
    setS((previous) => ({
      ...previous,
      appTheme: theme.id,
      theme: theme.mode,
      accent: theme.colors.accent,
      boardTheme: theme.board.id,
      pieceSet: theme.pieceSet,
      scenario: theme.scenario,
    }));
    setNotice(`Tema “${theme.name}” aplicado e salvo neste navegador.`);
  }
  function openThemeBuilder(theme: ProductTheme = activeTheme, id: string | null = null) {
    setEditingThemeId(id);
    setDraft(draftFromTheme(theme));
    setNotice("");
    setTab("theme-builder");
  }
  function saveTheme() {
    const name = draft.name.trim();
    if (name.length < 2) return setNotice("Dê um nome com pelo menos 2 caracteres ao tema.");
    if (!draft.description.trim()) return setNotice("Adicione uma breve descrição para reconhecer o tema depois.");
    const colors = [draft.bg, draft.panel, draft.panel2, draft.text, draft.muted, draft.border, draft.accent, draft.boardLight, draft.boardDark, draft.boardFrame, draft.boardCoord];
    if (!colors.every(isHexColor)) return setNotice("Confira as cores do tema: cada campo precisa conter uma cor válida.");
    const id = editingThemeId ?? `custom-${randomId()}`;
    const theme = themeFromDraft(draft, id);
    setS((previous) => ({
      ...previous,
      customThemes: previous.customThemes.some((item) => item.id === id)
        ? previous.customThemes.map((item) => item.id === id ? theme : item)
        : [...previous.customThemes, theme].slice(-30),
      appTheme: theme.id,
      theme: theme.mode,
      accent: theme.colors.accent,
      boardTheme: theme.board.id,
      pieceSet: theme.pieceSet,
      scenario: theme.scenario,
    }));
    setEditingThemeId(id);
    setTab("themes");
    setNotice(`“${theme.name}” foi salvo e aplicado. Ele fica guardado neste navegador.`);
  }
  function deleteTheme(id: string) {
    const theme = s.customThemes.find((item) => item.id === id);
    if (!theme || !window.confirm(`Excluir o tema “${theme.name}”?`)) return;
    const original = APP_THEMES[0];
    setS((previous) => {
      const customThemes = previous.customThemes.filter((item) => item.id !== id);
      if (previous.appTheme !== id) return { ...previous, customThemes };
      return {
        ...previous, customThemes, appTheme: original.id, theme: original.mode,
        accent: original.colors.accent, boardTheme: original.board.id, pieceSet: original.pieceSet, scenario: original.scenario,
      };
    });
    setNotice("Tema removido. Suas demais preferências e coleções foram preservadas.");
  }
  function downloadJson(filename: string, payload: unknown) {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  }
  function exportTheme(theme: ProductTheme) {
    downloadJson(`${theme.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "tema"}.json`, { kind: "ultimate-chess-theme", version: 1, theme });
  }
  async function importTheme(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 64_000) return setNotice("O arquivo do tema é maior que o limite de 64 KB.");
    try {
      const payload = objectValue(JSON.parse(await file.text()));
      const imported = payload?.kind === "ultimate-chess-theme" ? objectValue(payload.theme) : payload;
      if (!isProductTheme(imported)) throw new Error("Formato ou cores inválidos.");
      if (!SCENARIOS.some((scenario) => scenario.id === imported.scenario)) throw new Error("O cenário referenciado não existe nesta versão.");
      if (!PIECE_SETS.some((set) => set.id === imported.pieceSet) && !s.customPieceSets.some((set) => set.id === imported.pieceSet)) throw new Error("O conjunto de peças referenciado não está instalado.");
      const id = `custom-${randomId()}`;
      const theme: ProductTheme = {
        ...imported,
        id,
        name: imported.name.trim().slice(0, 36),
        board: { ...imported.board, id: `custom-board-${id}`, name: imported.board.name.slice(0, 60) },
      };
      setS((previous) => ({ ...previous, customThemes: [...previous.customThemes, theme].slice(-30) }));
      applyTheme(theme);
    } catch (error) {
      setNotice(`Não foi possível importar o tema: ${(error as Error).message}`);
    }
  }
  function openPieceEditor(set?: CustomPieceSet) {
    setEditingPieceId(set?.id ?? null);
    setPieceDraft(set ? {
      name: set.name, baseSetId: set.baseSetId, whiteFinish: set.whiteFinish,
      blackFinish: set.blackFinish, material: set.material, customSvg: set.customSvg,
    } : { name: "Minha coleção", baseSetId: "cburnett", whiteFinish: "natural", blackFinish: "natural", material: "wood" });
    setNotice("");
  }
  function savePieceSet() {
    const name = pieceDraft.name.trim();
    if (name.length < 2) return setNotice("Dê um nome com pelo menos 2 caracteres à coleção.");
    const id = editingPieceId ?? `custom-piece-${randomId()}`;
    const custom: CustomPieceSet = { ...pieceDraft, id, name };
    if (!isCustomPieceSet(custom)) return setNotice("Confira a base, os acabamentos e o material escolhidos.");
    const replacing = s.customPieceSets.some((item) => item.id === id);
    if (!replacing && s.customPieceSets.length >= MAX_CUSTOM_PIECE_SETS) return setNotice("Você já tem 30 coleções salvas. Exclua uma coleção antes de criar outra.");
    const artworkTotal = storedPieceArtworkSize(s.customPieceSets.filter((item) => item.id !== id)) + pieceArtworkSize(custom);
    if (artworkTotal > MAX_STORED_PIECE_ARTWORK) return setNotice("O total de SVGs próprios salvos passou de 512 KB. Remova arte de outras coleções ou reduza os arquivos.");
    setS((previous) => ({
      ...previous,
      customPieceSets: previous.customPieceSets.some((item) => item.id === id)
        ? previous.customPieceSets.map((item) => item.id === id ? custom : item)
        : [...previous.customPieceSets, custom].slice(-MAX_CUSTOM_PIECE_SETS),
      pieceSet: id,
    }));
    setEditingPieceId(id);
    setNotice(`Coleção “${name}” salva e selecionada.`);
  }
  async function importPieceArtwork(event: ChangeEvent<HTMLInputElement>, key: PieceAssetKey) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 12_000) return setNotice("Cada arquivo SVG pode ter no máximo 12 KB.");
    try {
      const data = svgDataUri(sanitizeSvg(await file.text()));
      const existing = Object.entries(pieceDraft.customSvg ?? {}).filter(([asset]) => asset !== key).reduce((total, [, src]) => total + src.length, 0);
      if (existing + data.length > 120_000) return setNotice("A coleção passou do limite local de 120 KB. Remova ou reduza alguns SVGs.");
      setPieceDraft((previous) => ({ ...previous, customSvg: { ...previous.customSvg, [key]: data } }));
      setNotice(`${key[0] === "w" ? "Peça branca" : "Peça preta"} · ${PIECE_NAMES[key[1].toLowerCase() as PieceType]} carregada. Salve a coleção para persistir.`);
    } catch (error) {
      setNotice(`Não foi possível usar o SVG: ${(error as Error).message}`);
    }
  }
  function removePieceArtwork(key: PieceAssetKey) {
    setPieceDraft((previous) => {
      const customSvg = { ...previous.customSvg };
      delete customSvg[key];
      return { ...previous, customSvg: Object.keys(customSvg).length ? customSvg : undefined };
    });
  }
  function deletePieceSet(id: string) {
    const custom = s.customPieceSets.find((item) => item.id === id);
    if (!custom || !window.confirm(`Excluir a coleção “${custom.name}”?`)) return;
    setS((previous) => ({
      ...previous,
      customPieceSets: previous.customPieceSets.filter((item) => item.id !== id),
      customThemes: previous.customThemes.map((theme) => theme.pieceSet === id ? { ...theme, pieceSet: custom.baseSetId } : theme),
      pieceSet: previous.pieceSet === id ? custom.baseSetId : previous.pieceSet,
    }));
    setNotice("Coleção removida; os temas que a usavam foram ligados à arte-base escolhida.");
  }
  function exportPieceSet(set: CustomPieceSet) {
    downloadJson(`${set.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "pecas"}.json`, { kind: "ultimate-chess-piece-set", version: 1, pieceSet: set });
  }
  async function importPieceSet(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 200_000) return setNotice("O arquivo da coleção é maior que o limite de 200 KB.");
    try {
      const payload = objectValue(JSON.parse(await file.text()));
      const imported = payload?.kind === "ultimate-chess-piece-set" ? payload.pieceSet : payload;
      if (!isCustomPieceSet(imported)) throw new Error("Formato inválido ou a arte-base não está instalada.");
      const sanitized = sanitizeImportedPieceSet(imported);
      const id = `custom-piece-${randomId()}`;
      const custom: CustomPieceSet = { ...sanitized, id, name: sanitized.name.trim().slice(0, 32) };
      if (s.customPieceSets.length >= MAX_CUSTOM_PIECE_SETS) return setNotice("Você já tem 30 coleções salvas. Exclua uma coleção antes de importar outra.");
      if (storedPieceArtworkSize([...s.customPieceSets, custom]) > MAX_STORED_PIECE_ARTWORK) return setNotice("O total de SVGs próprios salvos passou de 512 KB. Remova arte de outras coleções ou reduza os arquivos.");
      setS((previous) => ({ ...previous, customPieceSets: [...previous.customPieceSets, custom].slice(-MAX_CUSTOM_PIECE_SETS), pieceSet: id }));
      setNotice(`Coleção “${custom.name}” importada, limpa e selecionada.`);
    } catch (error) {
      setNotice(`Não foi possível importar a coleção: ${(error as Error).message}`);
    }
  }
  function restorePreferences() {
    setS((previous) => ({ ...DEFAULT_SETTINGS, customThemes: previous.customThemes, customPieceSets: previous.customPieceSets }));
    setNotice("Preferências padrão restauradas. Seus temas e coleções personalizados continuam salvos.");
  }
  function setThemeColor(key: keyof ThemeDraft, value: string) {
    setDraft((previous) => ({ ...previous, [key]: value }));
  }

  const tabs: [TabId, string, string][] = [
    ["themes", "Temas prontos", "✦"], ["theme-builder", "Criar tema", "＋"], ["pieces", "Peças", "♞"], ["preferences", "Preferências", "⚙"],
  ];
  const panelStyle: CSSProperties = { background: draft.bg, color: draft.text, borderColor: draft.border, fontFamily: FONT_STACKS[draft.font] };

  return (
    <div className="mx-auto max-w-7xl">
      <header className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="label">Personalize o seu Ultimate Chess</p>
          <h1 className="h1">A sua sala, as suas regras visuais</h1>
          <p className="muted mt-1 max-w-3xl text-sm">Temas completos, tabuleiros e coleções de peças são salvos localmente. Os pacotes licenciados antigos continuam disponíveis; criações próprias podem ser exportadas e importadas.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="chip">Ativo: {activeTheme.name}</span>
          <button className="btn" onClick={restorePreferences}>Restaurar preferências</button>
        </div>
      </header>

      <div className="tabs" role="tablist" aria-label="Personalização">
        {tabs.map(([id, label, icon]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={`tab ${tab === id ? "tab-on" : ""}`} onClick={() => { setTab(id); setNotice(""); }}>
            <span className="mr-1.5" aria-hidden="true">{icon}</span>{label}
          </button>
        ))}
      </div>

      {notice && <div className="mb-4 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/10 px-4 py-3 text-sm" role="status">{notice}</div>}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(300px,370px)]">
        <main className="min-w-0">
          {tab === "themes" && (
            <section aria-label="Temas completos">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <div><h2 className="text-lg font-bold">Temas completos</h2><p className="muted text-sm">Cada opção combina interface, tipografia, tabuleiro, conjunto de peças e cenário.</p></div>
                <div className="flex gap-2">
                  <button className="btn" onClick={() => themeFileRef.current?.click()}>Importar tema</button>
                  <button className="btn btn-primary" onClick={() => openThemeBuilder()}>＋ Criar tema</button>
                  <input ref={themeFileRef} className="hidden" type="file" accept="application/json,.json" onChange={importTheme} />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                {savedThemes.map((theme) => {
                  const custom = s.customThemes.some((item) => item.id === theme.id);
                  const chosen = s.appTheme === theme.id;
                  return (
                    <article key={theme.id} className="overflow-hidden rounded-2xl border transition" style={{ background: theme.colors.bg, color: theme.colors.text, borderColor: chosen ? theme.colors.accent : theme.colors.border, boxShadow: chosen ? `0 0 0 1px ${theme.colors.accent}` : undefined }}>
                      <button className="block w-full p-3 text-left" onClick={() => applyTheme(theme)} aria-pressed={chosen}>
                        <div className="grid grid-cols-[74px_1fr] gap-3">
                          <BoardSwatch light={theme.board.light} dark={theme.board.dark} frame={theme.board.frame} />
                          <div className="min-w-0">
                            <div className="mb-1 flex items-center gap-2">
                              <span className="truncate font-bold">{theme.name}</span>
                              {chosen && <span className="rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: theme.colors.accent, color: contrastText(theme.colors.accent) }}>ATIVO</span>}
                            </div>
                            <p className="line-clamp-2 min-h-10 text-xs opacity-75">{theme.description}</p>
                            <div className="mt-2 flex gap-1.5">
                              {[theme.colors.bg, theme.colors.panel, theme.colors.accent, theme.board.dark].map((color, index) => <span key={`${color}-${index}`} className="h-3.5 w-3.5 rounded-full border border-white/20" style={{ background: color }} />)}
                              <span className="ml-auto text-[10px] uppercase tracking-wider opacity-60">{theme.mode === "dark" ? "Escuro" : "Claro"} · {theme.font}</span>
                            </div>
                          </div>
                        </div>
                        <div className="mt-3 rounded-xl border p-2" style={{ background: theme.colors.panel, borderColor: theme.colors.border }}>
                          <div className="mb-2 flex items-center justify-between"><span className="text-[11px] font-semibold">Prévia da interface</span><span className="h-2 w-8 rounded-full" style={{ background: theme.colors.accent }} /></div>
                          <div className="flex gap-1.5"><span className="h-5 flex-1 rounded-md" style={{ background: theme.colors.panel2 }} /><span className="h-5 w-12 rounded-md" style={{ background: theme.colors.accent }} /></div>
                        </div>
                      </button>
                      {custom && (
                        <div className="flex flex-wrap gap-2 border-t px-3 py-2" style={{ borderColor: theme.colors.border }}>
                          <button className="text-xs font-semibold underline-offset-2 hover:underline" onClick={() => openThemeBuilder(theme, theme.id)}>Editar</button>
                          <button className="text-xs underline-offset-2 hover:underline" onClick={() => exportTheme(theme)}>Exportar</button>
                          <button className="ml-auto text-xs text-red-300 underline-offset-2 hover:underline" onClick={() => deleteTheme(theme.id)}>Excluir</button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {tab === "theme-builder" && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><h2 className="text-lg font-bold">{editingThemeId ? "Editar tema salvo" : "Criar o seu tema"}</h2><p className="muted text-sm">Ajuste o sistema visual inteiro — não só o fundo.</p></div>
                <button className="btn" onClick={() => { setEditingThemeId(null); setDraft(draftFromTheme(activeTheme)); }}>Usar o tema ativo como base</button>
              </div>
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
                <div className="space-y-4">
                  <div className="panel grid gap-3 p-4 sm:grid-cols-2">
                    <label><span className="label">Nome do tema</span><input className="input" maxLength={36} value={draft.name} onChange={(event) => setThemeColor("name", event.target.value)} placeholder="Ex.: Sala de torneio" /></label>
                    <label><span className="label">Descrição curta</span><input className="input" maxLength={120} value={draft.description} onChange={(event) => setThemeColor("description", event.target.value)} placeholder="A atmosfera deste tema" /></label>
                    <label><span className="label">Modo inicial</span><select className="input" value={draft.mode} onChange={(event) => setThemeColor("mode", event.target.value as ThemeDraft["mode"])}><option value="dark">Escuro</option><option value="light">Claro</option></select></label>
                    <label><span className="label">Tipografia</span><select className="input" value={draft.font} onChange={(event) => setThemeColor("font", event.target.value as ThemeFont)}><option value="system">Sans-serif do sistema</option><option value="serif">Serifada clássica</option><option value="mono">Monoespaçada</option></select></label>
                    <label className="sm:col-span-2"><span className="label">Arredondamento dos painéis: {draft.radius}px</span><input type="range" min={8} max={24} value={draft.radius} onChange={(event) => setDraft((previous) => ({ ...previous, radius: Number(event.target.value) }))} className="w-full" /></label>
                  </div>

                  <div className="panel p-4">
                    <h3 className="mb-3 font-bold">Paleta da interface</h3>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {([["bg", "Fundo"], ["panel", "Painéis"], ["panel2", "Painel elevado"], ["text", "Texto"], ["muted", "Texto secundário"], ["border", "Bordas"], ["accent", "Destaque"]] as [keyof ThemeDraft, string][]).map(([key, label]) => (
                        <label key={key} className="flex items-center gap-2 rounded-xl border border-[var(--border)] p-2">
                          <input type="color" value={draft[key] as string} onChange={(event) => setThemeColor(key, event.target.value)} className="h-9 w-10 cursor-pointer rounded border-0 bg-transparent p-0" aria-label={label} />
                          <span className="min-w-0"><span className="block text-xs font-semibold">{label}</span><span className="muted font-mono text-[10px]">{draft[key] as string}</span></span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="panel p-4">
                    <h3 className="mb-3 font-bold">Tabuleiro e conjunto inicial</h3>
                    <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {([["boardLight", "Casa clara"], ["boardDark", "Casa escura"], ["boardFrame", "Moldura"], ["boardCoord", "Coordenadas"]] as [keyof ThemeDraft, string][]).map(([key, label]) => (
                        <label key={key} className="flex items-center gap-2 rounded-xl border border-[var(--border)] p-2">
                          <input type="color" value={draft[key] as string} onChange={(event) => setThemeColor(key, event.target.value)} className="h-9 w-10 cursor-pointer rounded border-0 bg-transparent p-0" aria-label={label} />
                          <span className="text-xs font-semibold">{label}</span>
                        </label>
                      ))}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <label><span className="label">Nome do tabuleiro</span><input className="input" maxLength={60} value={draft.boardName} onChange={(event) => setThemeColor("boardName", event.target.value)} /></label>
                      <label><span className="label">Peças ao aplicar</span><select className="input" value={draft.pieceSet} onChange={(event) => setThemeColor("pieceSet", event.target.value)}>{PIECE_SETS.map((pieceSet) => <option key={pieceSet.id} value={pieceSet.id}>{pieceSet.name}</option>)}{s.customPieceSets.map((pieceSet) => <option key={pieceSet.id} value={pieceSet.id}>{pieceSet.name} · personalizada</option>)}</select></label>
                      <label><span className="label">Cenário inicial</span><select className="input" value={draft.scenario} onChange={(event) => setThemeColor("scenario", event.target.value)}>{SCENARIOS.map((scenario) => <option key={scenario.id} value={scenario.id}>{scenario.name}</option>)}</select></label>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button className="btn btn-primary" onClick={saveTheme}>{editingThemeId ? "Salvar alterações e aplicar" : "Salvar tema e aplicar"}</button>
                    <button className="btn" onClick={() => setTab("themes")}>Cancelar</button>
                  </div>
                </div>
                <div className="space-y-3">
                  <div className="rounded-2xl border p-3" style={panelStyle}>
                    <div className="mb-2 flex items-center justify-between"><div><p className="text-xs uppercase tracking-widest opacity-60">Prévia ao vivo</p><b>{draft.name || "Seu tema"}</b></div><span className="chip" style={{ borderColor: draft.accent, color: draft.accent }}>2D</span></div>
                    <Board2D width={8} height={8} pieces={sample} orientation="w" lastMove={["f1", "c4"]} targets={{ d5: "move", f7: "capture" }} selected="c4" settings={previewSettings} />
                    <div className="mt-3 flex gap-2"><button className="btn" style={{ borderColor: draft.border }}>Ação secundária</button><button className="btn btn-primary" style={{ background: draft.accent, borderColor: draft.accent, color: contrastText(draft.accent) }}>Ação principal</button></div>
                  </div>
                  <p className="muted text-xs">A prévia usa as cores e a tipografia do rascunho. O tema só substitui o atual depois de salvar.</p>
                </div>
              </div>
            </section>
          )}

          {tab === "pieces" && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div><h2 className="text-lg font-bold">Peças e coleções</h2><p className="muted text-sm">Os conjuntos antigos continuam disponíveis. Combine uma arte-base, acabamentos independentes e um material 3D.</p></div>
                <div className="flex gap-2">
                  <button className="btn" onClick={() => pieceFileRef.current?.click()}>Importar coleção</button>
                  <button className="btn btn-primary" onClick={() => openPieceEditor()}>＋ Criar peças</button>
                  <input ref={pieceFileRef} className="hidden" type="file" accept="application/json,.json" onChange={importPieceSet} />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                {PIECE_SETS.map((pieceSet) => {
                  const selected = s.pieceSet === pieceSet.id;
                  return (
                    <button key={pieceSet.id} className={`panel p-3 text-left transition hover:-translate-y-0.5 ${selected ? "ring-2 ring-[var(--accent)]" : ""}`} onClick={() => update("pieceSet", pieceSet.id)} aria-pressed={selected}>
                      <PieceStrip set={pieceSet} />
                      <div className="mt-2 flex items-center justify-between gap-2"><b className="text-sm">{pieceSet.name}</b>{selected && <span className="chip">Ativo</span>}</div>
                      <p className="muted mt-1 line-clamp-2 text-[10px]">{pieceSet.license}</p>
                    </button>
                  );
                })}
                {s.customPieceSets.map((custom) => {
                  const selected = s.pieceSet === custom.id;
                  const resolved = resolvePieceSet(custom.id, s.customPieceSets);
                  return (
                    <article key={custom.id} className={`panel p-3 ${selected ? "ring-2 ring-[var(--accent)]" : ""}`}>
                      <button className="block w-full text-left" onClick={() => update("pieceSet", custom.id)} aria-pressed={selected}>
                        <PieceStrip set={resolved} />
                        <div className="mt-2 flex items-center justify-between gap-2"><b className="text-sm">{custom.name}</b>{selected && <span className="chip">Ativo</span>}</div>
                        <p className="muted mt-1 text-[10px]">Base: {resolvePieceSet(custom.baseSetId).name} · {custom.material} 3D</p>
                      </button>
                      <div className="mt-2 flex gap-3 border-t border-[var(--border)] pt-2">
                        <button className="text-xs hover:underline" onClick={() => openPieceEditor(custom)}>Editar</button>
                        <button className="text-xs hover:underline" onClick={() => exportPieceSet(custom)}>Exportar</button>
                        <button className="ml-auto text-xs text-red-300 hover:underline" onClick={() => deletePieceSet(custom.id)}>Excluir</button>
                      </div>
                    </article>
                  );
                })}
              </div>

              <div className="panel p-4">
                <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                  <div><h3 className="font-bold">{editingPieceId ? "Editar coleção" : "Criar uma coleção de peças"}</h3><p className="muted text-xs">A coleção é sua; a licença da arte-base permanece atribuída ao respectivo autor.</p></div>
                  {editingPieceId && <button className="btn" onClick={() => openPieceEditor()}>Nova coleção</button>}
                </div>
                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px]">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label><span className="label">Nome</span><input className="input" maxLength={32} value={pieceDraft.name} onChange={(event) => setPieceDraft((previous) => ({ ...previous, name: event.target.value }))} /></label>
                    <label><span className="label">Desenho-base</span><select className="input" value={pieceDraft.baseSetId} onChange={(event) => setPieceDraft((previous) => ({ ...previous, baseSetId: event.target.value }))}>{PIECE_SETS.map((pieceSet) => <option key={pieceSet.id} value={pieceSet.id}>{pieceSet.name}</option>)}</select></label>
                    <label><span className="label">Acabamento das brancas</span><select className="input" value={pieceDraft.whiteFinish} onChange={(event) => setPieceDraft((previous) => ({ ...previous, whiteFinish: event.target.value as PieceFinishId }))}>{PIECE_FINISHES.map((finish) => <option key={finish.id} value={finish.id}>{finish.name}</option>)}</select></label>
                    <label><span className="label">Acabamento das pretas</span><select className="input" value={pieceDraft.blackFinish} onChange={(event) => setPieceDraft((previous) => ({ ...previous, blackFinish: event.target.value as PieceFinishId }))}>{PIECE_FINISHES.map((finish) => <option key={finish.id} value={finish.id}>{finish.name}</option>)}</select></label>
                    <label className="sm:col-span-2"><span className="label">Material no tabuleiro 3D</span><select className="input" value={pieceDraft.material} onChange={(event) => setPieceDraft((previous) => ({ ...previous, material: event.target.value as PieceMaterial }))}>{MATERIAL_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                    <div className="space-y-2 sm:col-span-2">
                      <div><span className="label">Arte SVG por peça (opcional)</span><p className="muted text-xs">Envie arquivos SVG vetoriais próprios para substituir peças específicas na vista 2D; as demais continuam usando o desenho-base. Scripts, links externos e elementos não vetoriais são removidos. Até 12 KB por arquivo, 120 KB por coleção e 512 KB de arte própria somada nas até 30 coleções. Na vista 3D, o material segue o controle acima. Importe apenas arte que você tem direito de usar.</p></div>
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-6">
                        {PIECE_ARTWORK.map(({ key, color, type }) => {
                          const hasCustomArtwork = !!pieceDraft.customSvg?.[key];
                          const sideName = color === "w" ? "Branca" : "Preta";
                          return (
                            <div key={key} className="panel2 min-w-0 rounded-xl p-2 text-center">
                              <p className="truncate text-[10px] font-semibold">{PIECE_NAMES[type]} {sideName.toLowerCase()}</p>
                              <div className="mx-auto my-1 h-10 w-10"><PieceImg t={type} c={color} set={piecePreview} size="34px" /></div>
                              <p className="mb-1 text-[9px] opacity-70">{hasCustomArtwork ? "Arte própria" : "Arte-base"}</p>
                              <label className="btn flex min-h-8 cursor-pointer items-center justify-center px-1 text-[10px]">
                                {hasCustomArtwork ? "Trocar SVG" : "Enviar SVG"}
                                <input className="sr-only" type="file" accept=".svg,image/svg+xml" aria-label={`${hasCustomArtwork ? "Trocar" : "Enviar"} SVG da peça ${PIECE_NAMES[type]} ${sideName.toLowerCase()}`} onChange={(event) => { void importPieceArtwork(event, key); }} />
                              </label>
                              {hasCustomArtwork && <button type="button" className="mt-1 w-full text-[10px] underline" onClick={() => removePieceArtwork(key)}>Usar arte-base</button>}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 sm:col-span-2"><button className="btn btn-primary" onClick={savePieceSet}>{editingPieceId ? "Salvar coleção" : "Criar e selecionar coleção"}</button><button className="btn" onClick={() => { setEditingPieceId(null); setPieceDraft({ name: "Minha coleção", baseSetId: "cburnett", whiteFinish: "natural", blackFinish: "natural", material: "wood" }); }}>Limpar rascunho</button></div>
                  </div>
                  <div className="panel2 p-3"><span className="label">Prévia das peças</span><PieceStrip set={piecePreview} /><p className="muted mt-2 text-[11px]">Base: {resolvePieceSet(pieceDraft.baseSetId).name}</p></div>
                </div>
              </div>
            </section>
          )}

          {tab === "preferences" && (
            <section className="space-y-4">
              <div className="panel p-4">
                <div className="mb-3"><h2 className="text-lg font-bold">Tabuleiro e cenário</h2><p className="muted text-sm">A escolha do tabuleiro e das peças pode ser independente do tema completo.</p></div>
                <div className="mb-4 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                  {boardThemes.map((board) => (
                    <button key={board.id} onClick={() => update("boardTheme", board.id)} className={`rounded-xl border p-2 text-center text-xs transition ${s.boardTheme === board.id ? "border-[var(--accent)] bg-[var(--accent)]/10" : "border-[var(--border)] hover:bg-white/5"}`} aria-pressed={s.boardTheme === board.id}>
                      <BoardSwatch light={board.light} dark={board.dark} frame={board.frame} /><span className="mt-1 block truncate">{board.name}</span>
                    </button>
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label><span className="label">Cenário</span><select className="input" value={s.scenario} onChange={(event) => update("scenario", event.target.value)}>{SCENARIOS.map((scenario) => <option key={scenario.id} value={scenario.id}>{scenario.name} · {scenario.group}</option>)}</select></label>
                  <label><span className="label">Peças ativas</span><select className="input" value={s.pieceSet} onChange={(event) => update("pieceSet", event.target.value)}>{PIECE_SETS.map((pieceSet) => <option key={pieceSet.id} value={pieceSet.id}>{pieceSet.name}</option>)}{s.customPieceSets.map((pieceSet) => <option key={pieceSet.id} value={pieceSet.id}>{pieceSet.name} · personalizada</option>)}</select></label>
                </div>
                <p className="muted mt-2 text-xs">Agora: {currentBoard.name} · {currentPieceSet.name}</p>
              </div>

              <div className="panel p-4">
                <h2 className="mb-1 text-lg font-bold">Partida padrão</h2>
                <p className="muted mb-3 text-sm">Novas partidas usam estas escolhas como ponto de partida; ainda é possível alterá-las antes de iniciar.</p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <label><span className="label">Modo inicial</span><select className="input" value={s.defaultMode} onChange={(event) => update("defaultMode", event.target.value as Settings["defaultMode"])}><option value="ai">Contra IA</option><option value="local">Dois jogadores no mesmo dispositivo</option></select></label>
                  <label><span className="label">Variante inicial</span><select className="input" value={s.defaultVariant} onChange={(event) => update("defaultVariant", event.target.value)}><option value="standard">Xadrez clássico</option>{VARIANTS.map((variant) => <option key={variant.id} value={variant.id}>{variant.name}{variant.status === "experimental" ? " · experimental" : ""}</option>)}</select></label>
                  <label><span className="label">Cor preferida ao criar partidas</span><select className="input" value={s.defaultColor} onChange={(event) => update("defaultColor", event.target.value as Settings["defaultColor"])}><option value="w">Brancas</option><option value="b">Pretas</option><option value="r">Sortear a cada partida</option></select></label>
                  <label><span className="label">Adversário padrão</span><select className="input" value={s.defaultPersonaId} onChange={(event) => update("defaultPersonaId", event.target.value)}>{PERSONAS.map((persona) => <option key={persona.id} value={persona.id}>{persona.avatar} {persona.name} · ~{persona.elo} Elo</option>)}{customOpponents.map((persona) => <option key={persona.id} value={persona.id}>{persona.avatar} {persona.name} · personalizado</option>)}</select></label>
                  <label><span className="label">Relógio inicial: {s.defaultMin === 0 ? "sem relógio" : `${s.defaultMin} min`}</span><input type="range" min={0} max={60} step={1} value={s.defaultMin} className="w-full" onChange={(event) => update("defaultMin", Number(event.target.value))} /></label>
                  <label><span className="label">Incremento: +{s.defaultInc} s</span><input type="range" min={0} max={30} step={1} value={s.defaultInc} className="w-full" onChange={(event) => update("defaultInc", Number(event.target.value))} /></label>
                  {s.defaultVariant !== "standard" && <label><span className="label">Força do motor de variantes: {s.defaultLevel}</span><input type="range" min={1} max={5} step={1} value={s.defaultLevel} className="w-full" onChange={(event) => update("defaultLevel", Number(event.target.value))} /></label>}
                </div>
              </div>

              <div className="panel p-4">
                <h2 className="mb-1 text-lg font-bold">Interface e controles</h2>
                <p className="muted mb-3 text-sm">Tema de interface: <b>{activeTheme.name}</b>. Você pode manter a paleta do tema e mudar apenas o modo claro/escuro.</p>
                <div className="flex flex-wrap items-center gap-2">
                  <button className={`btn ${s.theme === "dark" ? "btn-primary" : ""}`} onClick={() => update("theme", "dark")}>🌙 Modo escuro</button>
                  <button className={`btn ${s.theme === "light" ? "btn-primary" : ""}`} onClick={() => update("theme", "light")}>☀️ Modo claro</button>
                  <span className="muted ml-2 text-xs">Cor de destaque</span>
                  {ACCENTS.map((color) => <button key={color} aria-label={`Destaque ${color}`} aria-pressed={s.accent === color} onClick={() => update("accent", color)} className="h-7 w-7 rounded-full border-2" style={{ background: color, borderColor: s.accent === color ? "var(--text)" : "transparent" }} />)}
                  <input type="color" aria-label="Cor de destaque personalizada" value={s.accent} onChange={(event) => update("accent", event.target.value)} className="h-8 w-10 rounded" />
                </div>
                <div className="mt-4 grid gap-2 sm:grid-cols-2"><Toggle label="Interface compacta" checked={s.compact} onChange={(value) => update("compact", value)} /><Toggle label="Abrir jogos em 3D" checked={s.mode3d} onChange={(value) => update("mode3d", value)} /><Toggle label="Animações de lances" checked={s.animations} onChange={(value) => update("animations", value)} /><Toggle label="Coordenadas" checked={s.coords} onChange={(value) => update("coords", value)} /><Toggle label="Destacar último lance" checked={s.highlights} onChange={(value) => update("highlights", value)} /><Toggle label="Mostrar lances legais" checked={s.legalDots} onChange={(value) => update("legalDots", value)} /><Toggle label="Promover automaticamente a dama" checked={s.autoQueen} onChange={(value) => update("autoQueen", value)} /><Toggle label="Atalhos de teclado" checked={s.shortcuts} onChange={(value) => update("shortcuts", value)} /></div>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <label><span className="label">Duração da animação: {s.animMs} ms</span><input type="range" min={60} max={600} step={20} value={s.animMs} className="w-full" onChange={(event) => update("animMs", Number(event.target.value))} /></label>
                  <p className="muted self-end text-xs">Os controles 2D/3D também continuam acessíveis dentro de cada partida.</p>
                </div>
              </div>

              <div className="panel p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-lg font-bold">Áudio</h2><p className="muted text-sm">Controle os sons do jogo e ajuste o volume salvo para esta sessão e as próximas.</p></div><Toggle label="Sons ativados" checked={s.sounds} onChange={(value) => update("sounds", value)} /></div>
                <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto]">
                  <label><span className="label">Volume geral: {Math.round(s.volume * 100)}%</span><input type="range" min={0} max={1} step={0.05} value={s.volume} className="w-full" onChange={(event) => update("volume", Number(event.target.value))} /></label>
                  <button className="btn" disabled={!s.sounds} onClick={() => playSound("capture", s.volume)}>▶ Prévia de captura</button>
                </div>
              </div>
            </section>
          )}
        </main>

        <aside className="xl:sticky xl:top-4">
          {tab === "theme-builder" ? (
            <div className="space-y-2">
              <div className="rounded-2xl border p-3" style={panelStyle}>
                <p className="mb-2 text-xs uppercase tracking-widest opacity-60">Prévia ao vivo · rascunho</p>
                <Board2D width={8} height={8} pieces={sample} orientation="w" lastMove={["f1", "c4"]} targets={{ d5: "move", f7: "capture" }} selected="c4" settings={previewSettings} />
              </div>
              <div className="panel p-3"><p className="label">Resumo do tema</p><p className="font-semibold">{draft.name || "Tema sem nome"}</p><p className="muted mt-1 text-xs">{draft.description || "Sem descrição"}</p><div className="mt-3 flex gap-2"><button className="btn" style={{ borderColor: draft.border }}>Secundário</button><button className="btn btn-primary" style={{ background: draft.accent, borderColor: draft.accent, color: contrastText(draft.accent) }}>Principal</button></div></div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="rounded-2xl p-3" style={{ background: (SCENARIOS.find((scenario) => scenario.id === s.scenario) ?? SCENARIOS[0]).bg }}>
                <Board2D width={8} height={8} pieces={sample} orientation="w" lastMove={["f1", "c4"]} targets={{ d5: "move", f7: "capture" }} selected="c4" settings={s} />
              </div>
              <div className="panel p-3">
                <div className="flex items-center justify-between gap-2"><div><p className="label">Prévia da partida</p><b>{activeTheme.name}</b></div><span className="chip">{s.mode3d ? "3D padrão" : "2D padrão"}</span></div>
                <p className="muted mt-2 text-xs">{currentBoard.name} · {currentPieceSet.name} · {s.theme === "dark" ? "interface escura" : "interface clara"}</p>
                {tab === "pieces" && <div className="mt-3"><span className="label">Coleção ativa</span><PieceStrip set={currentPieceSet} /></div>}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
