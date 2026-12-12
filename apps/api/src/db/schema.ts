import { pgTable, uuid, text, timestamp, jsonb } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const plans = pgTable("plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  queryText: text("query_text"),
  rawJson: text("raw_json").notNull(),
  normalizedTree: jsonb("normalized_tree").notNull(),
  isAnalyzed: text("is_analyzed").notNull().default("false"), // "true" or "false"
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const analysisRuns = pgTable("analysis_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  planId: uuid("plan_id").references(() => plans.id, { onDelete: "cascade" }).notNull(),
  adapterMode: text("adapter_mode").notNull(),
  status: text("status").notNull().default("running"), // running, completed, cancelled, failed
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const observations = pgTable("observations", {
  id: uuid("id").primaryKey().defaultRandom(),
  runId: uuid("run_id").references(() => analysisRuns.id, { onDelete: "cascade" }).notNull(),
  planId: uuid("plan_id").references(() => plans.id, { onDelete: "cascade" }).notNull(),
  category: text("category").notNull(), // observation, hypothesis, next_check
  nodeIds: jsonb("node_ids").notNull(), // array of strings e.g. ["0.1"]
  title: text("title").notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
