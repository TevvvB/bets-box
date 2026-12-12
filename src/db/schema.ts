import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  pgView,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const timestamptz = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey(),
    email: text("email").notNull(),
    displayName: text("display_name"),
    avatarUrl: text("avatar_url"),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("users_email_lower_idx").on(sql`lower(${table.email})`),
    uniqueIndex("users_display_name_lower_idx")
      .on(sql`lower(trim(${table.displayName}))`)
      .where(sql`${table.displayName} is not null and trim(${table.displayName}) <> ''`),
  ],
);

export const members = pgTable("members", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  role: text("role", { enum: ["admin", "member"] }).notNull().default("member"),
  joinedAt: timestamptz("joined_at").notNull().defaultNow(),
});

export const seasons = pgTable("seasons", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  startsAt: timestamptz("starts_at").notNull(),
  endsAt: timestamptz("ends_at").notNull(),
  startingBankroll: integer("starting_bankroll").notNull().default(1000),
  weeklyAllowance: integer("weekly_allowance").notNull().default(100),
  forfeit: text("forfeit"),
  playoffWeekEnabled: boolean("playoff_week_enabled").notNull().default(false),
  createdBy: uuid("created_by")
    .notNull()
    .references(() => users.id),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
});

export const invites = pgTable("invites", {
  id: uuid("id").primaryKey().defaultRandom(),
  codeHash: text("code_hash").notNull().unique(),
  createdBy: uuid("created_by")
    .notNull()
    .references(() => users.id),
  expiresAt: timestamptz("expires_at"),
  maxUses: integer("max_uses"),
  useCount: integer("use_count").notNull().default(0),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
});

export const markets = pgTable(
  "markets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    seasonId: uuid("season_id")
      .notNull()
      .references(() => seasons.id),
    proposerId: uuid("proposer_id")
      .notNull()
      .references(() => users.id),
    question: text("question").notNull(),
    category: text("category"),
    proposerSide: text("proposer_side", { enum: ["yes", "no"] }).notNull(),
    entryClosesAt: timestamptz("entry_closes_at").notNull(),
    resolvesAt: timestamptz("resolves_at").notNull(),
    status: text("status", {
      enum: ["open", "grace", "locked", "awaiting_result", "ruling", "settled", "cancelled"],
    })
      .notNull()
      .default("open"),
    judgeUserId: uuid("judge_user_id").references(() => users.id),
    judgeStatus: text("judge_status", {
      enum: ["none", "invited", "accepted", "declined", "vetoed"],
    })
      .notNull()
      .default("none"),
    needsJudge: boolean("needs_judge").notNull().default(false),
    rulingMode: text("ruling_mode", { enum: ["judge", "community"] }),
    voteOpensAt: timestamptz("vote_opens_at"),
    voteClosesAt: timestamptz("vote_closes_at"),
    claimOpenAt: timestamptz("claim_open_at"),
    settledOutcome: text("settled_outcome", { enum: ["yes", "no", "void"] }),
    vetoesUsed: integer("vetoes_used").notNull().default(0),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
  },
  (table) => [index("markets_status_entry_idx").on(table.status, table.entryClosesAt)],
);

export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    seasonId: uuid("season_id")
      .notNull()
      .references(() => seasons.id),
    marketId: uuid("market_id").references(() => markets.id),
    amount: integer("amount").notNull(),
    kind: text("kind", {
      enum: ["starting_bankroll", "weekly_allowance", "stake", "refund", "payout"],
    }).notNull(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    occurredAt: timestamptz("occurred_at").notNull(),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
  },
  (table) => [index("ledger_entries_user_season_idx").on(table.userId, table.seasonId)],
);

export const stakes = pgTable(
  "stakes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    marketId: uuid("market_id")
      .notNull()
      .references(() => markets.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    seasonId: uuid("season_id")
      .notNull()
      .references(() => seasons.id),
    side: text("side", { enum: ["yes", "no"] }).notNull(),
    amount: integer("amount").notNull(),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
  },
  (table) => [index("stakes_market_user_idx").on(table.marketId, table.userId)],
);

export const claims = pgTable("claims", {
  id: uuid("id").primaryKey().defaultRandom(),
  marketId: uuid("market_id")
    .notNull()
    .references(() => markets.id),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  body: text("body").notNull(),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
});

export const judgeVolunteers = pgTable(
  "judge_volunteers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    marketId: uuid("market_id")
      .notNull()
      .references(() => markets.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
  },
  (table) => [uniqueIndex("judge_volunteers_unique").on(table.marketId, table.userId)],
);

export const votes = pgTable(
  "votes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    marketId: uuid("market_id")
      .notNull()
      .references(() => markets.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    choice: text("choice", { enum: ["yes", "no", "void", "not_yet"] }).notNull(),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
  },
  (table) => [index("votes_market_user_idx").on(table.marketId, table.userId, table.createdAt)],
);

export const rulings = pgTable("rulings", {
  id: uuid("id").primaryKey().defaultRandom(),
  marketId: uuid("market_id")
    .notNull()
    .references(() => markets.id),
  judgeId: uuid("judge_id")
    .notNull()
    .references(() => users.id),
  outcome: text("outcome", { enum: ["yes", "no", "void"] }).notNull(),
  explanation: text("explanation").notNull(),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
});

export const comments = pgTable("comments", {
  id: uuid("id").primaryKey().defaultRandom(),
  marketId: uuid("market_id")
    .notNull()
    .references(() => markets.id),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  body: text("body").notNull(),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
});

export const marketEvents = pgTable(
  "market_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    marketId: uuid("market_id")
      .notNull()
      .references(() => markets.id),
    actorId: uuid("actor_id").references(() => users.id),
    type: text("type").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
  },
  (table) => [index("market_events_market_idx").on(table.marketId, table.createdAt)],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    marketId: uuid("market_id").references(() => markets.id),
    kind: text("kind").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    readAt: timestamptz("read_at"),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
  },
  (table) => [index("notifications_user_idx").on(table.userId, table.createdAt)],
);

export const bankrolls = pgView("bankrolls", {
  userId: uuid("user_id").notNull(),
  seasonId: uuid("season_id").notNull(),
  bankroll: integer("bankroll").notNull(),
}).existing();

export const pointsAtRisk = pgView("points_at_risk", {
  userId: uuid("user_id").notNull(),
  seasonId: uuid("season_id").notNull(),
  atRisk: integer("at_risk").notNull(),
}).existing();

export const netWorth = pgView("net_worth", {
  userId: uuid("user_id").notNull(),
  seasonId: uuid("season_id").notNull(),
  bankroll: integer("bankroll").notNull(),
  atRisk: integer("at_risk").notNull(),
  netWorth: integer("net_worth").notNull(),
}).existing();
