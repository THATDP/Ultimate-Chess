"use client";
import { useCallback, useSyncExternalStore, useEffect, useMemo, useState } from "react";
import type { Persona } from "./engines";
import { isCustomPieceSet, isHexColor, isProductTheme, type CustomPieceSet, type ProductTheme } from "./themes";

const cache = new Map<string, { raw: string | null; val: unknown }>();
function read<T>(key: string, initial: T): T {
  if (typeof window === "undefined") return initial;
  const raw = localStorage.getItem(key);
  const c = cache.get(key);
  if (c && c.raw === raw) return c.val as T;
  let val: unknown = initial;
  if (raw) {
    try {
      val = JSON.parse(raw);
    } catch {
      /* usa o padrão */
    }
  }
  cache.set(key, { raw, val });
  return val as T;
}
export function writeLocal<T>(key: string, v: T) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* quota */
  }
  window.dispatchEvent(new Event("uc-store"));
}
export function readLocal<T>(key: string, initial: T): T {
  return read(key, initial);
}
export function useLocal<T>(key: string, initial: T) {
  const sub = useCallback((cb: () => void) => {
    window.addEventListener("uc-store", cb);
    window.addEventListener("storage", cb);
    return () => {
      window.removeEventListener("uc-store", cb);
      window.removeEventListener("storage", cb);
    };
  }, []);
  const val = useSyncExternalStore(sub, () => read(key, initial), () => initial);
  const set = useCallback(
    (v: T | ((p: T) => T)) => {
      const cur = read(key, initial);
      writeLocal(key, typeof v === "function" ? (v as (p: T) => T)(cur) : v);
    },
    [key, initial],
  );
  return [val, set] as const;
}
export function useMounted() {
  const [m, setM] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setM(true), 0);
    return () => window.clearTimeout(timer);
  }, []);
  return m;
}

export interface Settings {
  theme: "dark" | "light";
  appTheme: string;
  customThemes: ProductTheme[];
  customPieceSets: CustomPieceSet[];
  defaultVariant: string;
  defaultMode: "ai" | "local";
  defaultColor: "w" | "b" | "r";
  defaultPersonaId: string;
  defaultLevel: number;
  defaultMin: number;
  defaultInc: number;
  accent: string;
  boardTheme: string;
  pieceSet: string;
  scenario: string;
  sounds: boolean;
  volume: number;
  animations: boolean;
  animMs: number;
  coords: boolean;
  highlights: boolean;
  legalDots: boolean;
  compact: boolean;
  mode3d: boolean;
  autoQueen: boolean;
  shortcuts: boolean;
}
export const DEFAULT_SETTINGS: Settings = {
  theme: "dark", appTheme: "ultimate", customThemes: [], customPieceSets: [], defaultVariant: "standard", defaultMode: "ai", defaultColor: "w", defaultPersonaId: "casual", defaultLevel: 3, defaultMin: 5, defaultInc: 0, accent: "#f5b942", boardTheme: "classico", pieceSet: "cburnett", scenario: "minimalista", sounds: true, volume: 0.5, animations: true, animMs: 220,
  coords: true, highlights: true, legalDots: true, compact: false, mode3d: false, autoQueen: false, shortcuts: true,
};

function normalizeSettings(value: unknown): Settings {
  const saved = value && typeof value === "object" && !Array.isArray(value) ? value as Partial<Settings> : {};
  const volume = Number(saved.volume);
  const animMs = Number(saved.animMs);
  const defaultLevel = Number(saved.defaultLevel);
  const defaultMin = Number(saved.defaultMin);
  const defaultInc = Number(saved.defaultInc);
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    theme: saved.theme === "light" ? "light" : "dark",
    appTheme: typeof saved.appTheme === "string" ? saved.appTheme : DEFAULT_SETTINGS.appTheme,
    customThemes: Array.isArray(saved.customThemes) ? saved.customThemes.filter(isProductTheme).slice(-30) : [],
    customPieceSets: Array.isArray(saved.customPieceSets) ? saved.customPieceSets.filter(isCustomPieceSet).slice(-30) : [],
    defaultVariant: typeof saved.defaultVariant === "string" ? saved.defaultVariant : DEFAULT_SETTINGS.defaultVariant,
    defaultMode: saved.defaultMode === "local" ? "local" : "ai",
    defaultColor: saved.defaultColor === "b" || saved.defaultColor === "r" ? saved.defaultColor : "w",
    defaultPersonaId: typeof saved.defaultPersonaId === "string" ? saved.defaultPersonaId : DEFAULT_SETTINGS.defaultPersonaId,
    defaultLevel: Number.isFinite(defaultLevel) ? Math.max(1, Math.min(5, Math.round(defaultLevel))) : DEFAULT_SETTINGS.defaultLevel,
    defaultMin: Number.isFinite(defaultMin) ? Math.max(0, Math.min(180, Math.round(defaultMin))) : DEFAULT_SETTINGS.defaultMin,
    defaultInc: Number.isFinite(defaultInc) ? Math.max(0, Math.min(60, Math.round(defaultInc))) : DEFAULT_SETTINGS.defaultInc,
    accent: isHexColor(saved.accent) ? saved.accent : DEFAULT_SETTINGS.accent,
    volume: Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : DEFAULT_SETTINGS.volume,
    animMs: Number.isFinite(animMs) ? Math.max(60, Math.min(600, Math.round(animMs / 20) * 20)) : DEFAULT_SETTINGS.animMs,
  };
}

export function useSettings() {
  const [stored, setStored] = useLocal<Settings>("uc.settings", DEFAULT_SETTINGS);
  const settings = useMemo(() => normalizeSettings(stored), [stored]);
  const setSettings = useCallback((value: Settings | ((previous: Settings) => Settings)) => {
    setStored((previous) => {
      const normalized = normalizeSettings(previous);
      const next = typeof value === "function" ? value(normalized) : value;
      return normalizeSettings(next);
    });
  }, [setStored]);
  return [settings, setSettings] as const;
}

// ---- dados locais ----
export interface SavedGame { id: string; pgn: string; variant: string; result: string; white: string; black: string; date: number; reason: string }
export interface Stats {
  puzzles: { solved: number; failed: number; byCat: Record<string, { s: number; f: number }>; log: { t: number; cat: string; ok: boolean }[] };
  games: { played: number; won: number; lost: number; drawn: number; variants: string[] };
  dailyDone: string[];
  xp: number;
  lessonsDone: Record<string, number>;
  arena: ArenaRecord[];
  campaign: number;
  review: { q: string; o: string[]; a: number; w: string; box: number; due: number }[];
  beat: string[];
  repertoire: { id: string; name: string; side: "w" | "b"; moves: string }[];
  day: { date: string; puzzles: number; games: number; lessons: number };
}
export interface ArenaRecord { id: string; date: number; a: string; b: string; games: number; wa: number; wb: number; draws: number; movetime: number; pgns: string[] }
export const DEFAULT_STATS: Stats = {
  puzzles: { solved: 0, failed: 0, byCat: {}, log: [] }, games: { played: 0, won: 0, lost: 0, drawn: 0, variants: [] }, dailyDone: [], xp: 0, lessonsDone: {}, arena: [], campaign: 0, review: [], beat: [], repertoire: [],
  day: { date: "", puzzles: 0, games: 0, lessons: 0 },
};
export const useStats = () => useLocal<Stats>("uc.stats", DEFAULT_STATS);
export const EMPTY_GAMES: SavedGame[] = [];
export const useSavedGames = () => useLocal<SavedGame[]>("uc.games", EMPTY_GAMES);

export interface RecoverableConfig {
  variant: string;
  mode: "ai" | "local";
  color: "w" | "b" | "r";
  personaId: string;
  level: number;
  min: number;
  inc: number;
  startFen?: string;
}
export interface RecoverableMove { from?: string; to: string; promo?: string; drop?: string }
export interface RecoverableGame {
  version: 1;
  id: string;
  createdAt: number;
  savedAt: number;
  config: RecoverableConfig;
  human: "w" | "b" | "both";
  moves: RecoverableMove[];
  whiteMs: number;
  blackMs: number;
  clockRunning: boolean;
}
export const EMPTY_RECOVERABLE_GAMES: RecoverableGame[] = [];
const MAX_RECOVERABLE_CLOCK_MS = 10_800_000 + 1_000 * 60_000;
export const useRecoverableGames = () => useLocal<RecoverableGame[]>("uc.recoverable-games", EMPTY_RECOVERABLE_GAMES);

export function isRecoverableGame(value: unknown): value is RecoverableGame {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const game = value as Partial<RecoverableGame>;
  const config = game.config;
  const validSquare = (square: unknown) => typeof square === "string" && /^[a-p]\d{1,2}$/.test(square);
  if (game.version !== 1 || typeof game.id !== "string" || game.id.length < 1 || game.id.length > 80
      || !Number.isFinite(game.createdAt) || !Number.isFinite(game.savedAt)
      || (game.human !== "w" && game.human !== "b" && game.human !== "both")
      || typeof game.clockRunning !== "boolean"
      || !Number.isFinite(game.whiteMs) || !Number.isFinite(game.blackMs)
      || (game.whiteMs ?? -1) < 0 || (game.whiteMs ?? Infinity) > MAX_RECOVERABLE_CLOCK_MS
      || (game.blackMs ?? -1) < 0 || (game.blackMs ?? Infinity) > MAX_RECOVERABLE_CLOCK_MS
      || !Array.isArray(game.moves) || game.moves.length > 2000 || !config) return false;
  if (typeof config.variant !== "string" || !config.variant || config.variant.length > 900
      || (config.mode !== "ai" && config.mode !== "local")
      || (config.color !== "w" && config.color !== "b" && config.color !== "r")
      || typeof config.personaId !== "string"
      || !Number.isInteger(config.level) || (config.level ?? 0) < 1 || (config.level ?? 0) > 5
      || !Number.isInteger(config.min) || (config.min ?? -1) < 0 || (config.min ?? Infinity) > 180
      || !Number.isInteger(config.inc) || (config.inc ?? -1) < 0 || (config.inc ?? Infinity) > 60
      || (config.startFen !== undefined && (typeof config.startFen !== "string" || config.startFen.length > 20_000))) return false;
  return game.moves.every((move) => Boolean(move) && typeof move === "object"
    && validSquare(move.to) && (move.from === undefined || validSquare(move.from))
    && (move.promo === undefined || /^[a-z]$/i.test(move.promo))
    && (move.drop === undefined || /^[a-z]$/i.test(move.drop)));
}
export const EMPTY_PERSONAS: Persona[] = [];
export const useCustomOpponents = () => useLocal<Persona[]>("uc.opponents", EMPTY_PERSONAS);
export interface CustomEngine { id: string; name: string; url: string }
export const EMPTY_ENGINES: CustomEngine[] = [];
export const useCustomEngines = () => useLocal<CustomEngine[]>("uc.engines", EMPTY_ENGINES);
export const EMPTY_CREATIONS: { id: string; name: string; data: string; date: number }[] = [];
export const useCreations = () => useLocal("uc.creations", EMPTY_CREATIONS);

const today = () => new Date().toISOString().slice(0, 10);
export function bump(mut: (s: Stats) => void) {
  const s: Stats = JSON.parse(JSON.stringify(read("uc.stats", DEFAULT_STATS)));
  if (s.day.date !== today()) s.day = { date: today(), puzzles: 0, games: 0, lessons: 0 };
  mut(s);
  writeLocal("uc.stats", s);
}
export const addXp = (n: number) => bump((s) => void (s.xp += n));
export const levelOf = (xp: number) => Math.floor(Math.sqrt(xp / 60)) + 1;
export const xpForLevel = (l: number) => (l - 1) * (l - 1) * 60;

export function recordGame(variant: string, result: string, humanColor: "w" | "b" | "both", pgn: string, white: string, black: string, reason: string, opponentId?: string) {
  const id = Math.random().toString(36).slice(2, 10);
  const prev = read<SavedGame[]>("uc.games", EMPTY_GAMES);
  writeLocal("uc.games", [{ id, pgn, variant, result, white, black, date: Date.now(), reason }, ...prev].slice(0, 60));
  bump((s) => {
    s.games.played++;
    s.day.games++;
    if (!s.games.variants.includes(variant)) s.games.variants.push(variant);
    if (humanColor !== "both") {
      const win = (result === "1-0" && humanColor === "w") || (result === "0-1" && humanColor === "b");
      if (result === "1/2-1/2") {
        s.games.drawn++;
        s.xp += 15;
      } else if (win) {
        s.games.won++;
        s.xp += 40;
        if (opponentId && !s.beat.includes(opponentId)) s.beat.push(opponentId);
      } else {
        s.games.lost++;
        s.xp += 10;
      }
    } else s.xp += 10;
  });
}

export interface Achievement { id: string; name: string; desc: string; icon: string; test: (s: Stats) => boolean }
export const ACHIEVEMENTS: Achievement[] = [
  { id: "first", name: "Primeiro passo", desc: "Termine uma partida.", icon: "🎬", test: (s) => s.games.played >= 1 },
  { id: "win", name: "Vitória!", desc: "Vença uma partida contra IA.", icon: "🏆", test: (s) => s.games.won >= 1 },
  { id: "wins10", name: "Veterano", desc: "Vença 10 partidas.", icon: "🎖️", test: (s) => s.games.won >= 10 },
  { id: "p10", name: "Caçador de táticas", desc: "Resolva 10 problemas.", icon: "🎯", test: (s) => s.puzzles.solved >= 10 },
  { id: "p50", name: "Mestre das táticas", desc: "Resolva 50 problemas.", icon: "🧩", test: (s) => s.puzzles.solved >= 50 },
  { id: "l1", name: "Aluno aplicado", desc: "Conclua 5 lições.", icon: "📘", test: (s) => Object.keys(s.lessonsDone).length >= 5 },
  { id: "l2", name: "Formado", desc: "Conclua 25 lições.", icon: "🎓", test: (s) => Object.keys(s.lessonsDone).length >= 25 },
  { id: "var", name: "Explorador de universos", desc: "Jogue 3 variantes diferentes.", icon: "🌌", test: (s) => s.games.variants.length >= 3 },
  { id: "arena", name: "Engenheiro de IA", desc: "Realize uma competição entre motores.", icon: "🤖", test: (s) => s.arena.length >= 1 },
  { id: "daily", name: "Rotina diária", desc: "Resolva 3 desafios diários.", icon: "📅", test: (s) => s.dailyDone.length >= 3 },
  { id: "campaign", name: "Herói da campanha", desc: "Complete a campanha.", icon: "🗡️", test: (s) => s.campaign >= 6 },
  { id: "master", name: "Quebra-mestre", desc: "Vença a IA Mestre.", icon: "👑", test: (s) => s.beat.includes("mestre") },
];
export function missionsFor(s: Stats) {
  const d = s.day.date === today() ? s.day : { date: "", puzzles: 0, games: 0, lessons: 0 };
  return [
    { id: "m1", name: "Resolva 5 problemas", cur: d.puzzles, goal: 5, xp: 40 },
    { id: "m2", name: "Jogue 1 partida", cur: d.games, goal: 1, xp: 30 },
    { id: "m3", name: "Conclua 1 lição", cur: d.lessons, goal: 1, xp: 50 },
  ];
}
export const todayKey = today;
