import { pgTable, serial, text, integer, bigint, boolean, jsonb, real, uniqueIndex, primaryKey } from "drizzle-orm/pg-core";

export const players = pgTable("players", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  passHash: text("pass_hash"),
  salt: text("salt"),
  guest: boolean("guest").notNull().default(false),
  elo: integer("elo").notNull().default(1200),
  wins: integer("wins").notNull().default(0),
  losses: integer("losses").notNull().default(0),
  draws: integer("draws").notNull().default(0),
  xp: integer("xp").notNull().default(0),
  lastSeen: bigint("last_seen", { mode: "number" }).notNull().default(0),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});

export const sessions = pgTable("sessions", {
  token: text("token").primaryKey(),
  playerId: integer("player_id").notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});

export type MoveRec = { san: string; from?: string; to: string; promo?: string; drop?: string; fen: string };

export const games = pgTable("games", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  variant: text("variant").notNull(),
  whiteId: integer("white_id"),
  blackId: integer("black_id"),
  inviteeId: integer("invitee_id"),
  creatorId: integer("creator_id").notNull(),
  startFen: text("start_fen").notNull(),
  fen: text("fen").notNull(),
  moves: jsonb("moves").$type<MoveRec[]>().notNull().default([]),
  status: text("status").notNull().default("waiting"),
  result: text("result").notNull().default("*"),
  reason: text("reason").notNull().default(""),
  timeBase: integer("time_base").notNull().default(0),
  inc: integer("inc").notNull().default(0),
  whiteMs: integer("white_ms").notNull().default(0),
  blackMs: integer("black_ms").notNull().default(0),
  lastMoveAt: bigint("last_move_at", { mode: "number" }).notNull().default(0),
  drawOffer: text("draw_offer"),
  isPublic: boolean("is_public").notNull().default(true),
  rated: boolean("rated").notNull().default(false),
  tournamentId: integer("tournament_id"),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});

export const viewers = pgTable(
  "viewers",
  { code: text("code").notNull(), vkey: text("vkey").notNull(), ts: bigint("ts", { mode: "number" }).notNull() },
  (t) => [primaryKey({ columns: [t.code, t.vkey] })],
);

export const chat = pgTable("chat", {
  id: serial("id").primaryKey(),
  scope: text("scope").notNull(),
  playerId: integer("player_id").notNull(),
  name: text("name").notNull(),
  text: text("text").notNull(),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});

export const friends = pgTable(
  "friends",
  {
    id: serial("id").primaryKey(),
    fromId: integer("from_id").notNull(),
    toId: integer("to_id").notNull(),
    status: text("status").notNull().default("pending"),
  },
  (t) => [uniqueIndex("friends_pair").on(t.fromId, t.toId)],
);

export const tournaments = pgTable("tournaments", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  format: text("format").notNull(),
  variant: text("variant").notNull().default("standard"),
  timeBase: integer("time_base").notNull().default(300000),
  inc: integer("inc").notNull().default(0),
  status: text("status").notNull().default("open"),
  creatorId: integer("creator_id").notNull(),
  round: integer("round").notNull().default(0),
  maxRounds: integer("max_rounds").notNull().default(0),
  winnerId: integer("winner_id"),
  season: integer("season").notNull().default(1),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});

export const tournamentPlayers = pgTable(
  "tournament_players",
  {
    id: serial("id").primaryKey(),
    tid: integer("tid").notNull(),
    playerId: integer("player_id").notNull(),
    score: real("score").notNull().default(0),
    eliminated: boolean("eliminated").notNull().default(false),
    hadBye: boolean("had_bye").notNull().default(false),
  },
  (t) => [uniqueIndex("tp_pair").on(t.tid, t.playerId)],
);

export const tournamentMatches = pgTable("tournament_matches", {
  id: serial("id").primaryKey(),
  tid: integer("tid").notNull(),
  round: integer("round").notNull(),
  whiteId: integer("white_id").notNull(),
  blackId: integer("black_id"),
  gameCode: text("game_code"),
  result: text("result").notNull().default("*"),
});

export const creations = pgTable("creations", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  authorId: integer("author_id").notNull(),
  authorName: text("author_name").notNull(),
  kind: text("kind").notNull(),
  data: text("data").notNull(),
  likes: integer("likes").notNull().default(0),
  createdAt: bigint("created_at", { mode: "number" }).notNull(),
});
