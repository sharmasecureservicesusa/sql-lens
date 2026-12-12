import fastify from "fastify";
import fastifyCookie from "@fastify/cookie";
import fastifyCors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import bcrypt from "bcryptjs";
import { eq, desc } from "drizzle-orm";
import * as schema from "./db/schema.js";
import { parseAndNormalizePlan } from "./services/planParser.js";
import { streamPlanObservations } from "./services/streamAnalyzer.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = fastify({ logger: true });

const databaseUrl = process.env.DATABASE_URL || "postgresql://sqllens:sqllens_secret@localhost:5432/sqllens_db";
const pool = new pg.Pool({ connectionString: databaseUrl });
const db = drizzle(pool, { schema });

await app.register(fastifyCookie, {
  secret: process.env.SESSION_SECRET || "sql_lens_dev_session_secret_32_chars",
});

await app.register(fastifyCors, {
  origin: true,
  credentials: true,
});

async function initDb() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS plans (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        title TEXT NOT NULL,
        query_text TEXT,
        raw_json TEXT NOT NULL,
        normalized_tree JSONB NOT NULL,
        is_analyzed TEXT NOT NULL DEFAULT 'false',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS analysis_runs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        plan_id UUID NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
        adapter_mode TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'running',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS observations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        run_id UUID NOT NULL REFERENCES analysis_runs(id) ON DELETE CASCADE,
        plan_id UUID NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
        category TEXT NOT NULL,
        node_ids JSONB NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const dbaEmail = process.env.OWNER_EMAIL || "dba@company.local";
    const existing = await db.select().from(schema.users).where(eq(schema.users.email, dbaEmail));
    if (existing.length === 0) {
      const hash = await bcrypt.hash(process.env.OWNER_PASSWORD || "sql_lens_dba_password", 10);
      await db.insert(schema.users).values({ email: dbaEmail, passwordHash: hash });

      // Seed canonical demo plan: Orders join Customers report
      const demoPlanJson = JSON.stringify([
        {
          Plan: {
            "Node Type": "Hash Join",
            "Startup Cost": 105.00,
            "Total Cost": 450.50,
            "Plan Rows": 5000,
            "Plan Width": 64,
            "Actual Startup Time": 1.25,
            "Actual Total Time": 14.80,
            "Actual Rows": 4850,
            "Actual Loops": 1,
            Plans: [
              {
                "Node Type": "Seq Scan",
                "Relation Name": "customers",
                "Startup Cost": 0.00,
                "Total Cost": 85.00,
                "Plan Rows": 2000,
                "Plan Width": 32,
                "Actual Startup Time": 0.04,
                "Actual Total Time": 2.10,
                "Actual Rows": 2000,
                "Actual Loops": 1
              },
              {
                "Node Type": "Seq Scan",
                "Relation Name": "orders",
                "Startup Cost": 0.00,
                "Total Cost": 250.00,
                "Plan Rows": 25000,
                "Plan Width": 32,
                "Actual Startup Time": 0.05,
                "Actual Total Time": 10.40,
                "Actual Rows": 25000,
                "Actual Loops": 1
              }
            ]
          }
        }
      ]);

      const { rootNode, isAnalyzed } = parseAndNormalizePlan(demoPlanJson);
      await db.insert(schema.plans).values({
        title: "Demo: Customer Orders Revenue Report",
        queryText: "SELECT c.name, o.total FROM customers c JOIN orders o ON c.id = o.customer_id;",
        rawJson: demoPlanJson,
        normalizedTree: rootNode as any,
        isAnalyzed: isAnalyzed ? "true" : "false",
      });
    }
  } catch (err) {
    app.log.error(err, "DB init error");
  }
}

// Plans API
app.get("/api/plans", async () => {
  return await db.select().from(schema.plans).orderBy(desc(schema.plans.createdAt));
});

app.post("/api/plans", async (req, reply) => {
  const data = req.body as any;
  try {
    const { rootNode, isAnalyzed } = parseAndNormalizePlan(data.rawJson);
    const [plan] = await db.insert(schema.plans).values({
      title: data.title || "Parsed PostgreSQL Query Plan",
      queryText: data.queryText || "",
      rawJson: data.rawJson,
      normalizedTree: rootNode as any,
      isAnalyzed: isAnalyzed ? "true" : "false",
    }).returning();
    return plan;
  } catch (err: any) {
    return reply.status(400).send({ error: err.message });
  }
});

app.get("/api/plans/:id", async (req, reply) => {
  const { id } = req.params as any;
  const [plan] = await db.select().from(schema.plans).where(eq(schema.plans.id, id));
  if (!plan) return reply.status(404).send({ error: "Plan not found" });

  const obsList = await db.select().from(schema.observations).where(eq(schema.observations.planId, id));
  return { ...plan, observations: obsList };
});

// Streaming NDJSON Analysis Endpoint
app.get("/api/plans/:id/analyze", async (req, reply) => {
  const { id } = req.params as any;
  const [plan] = await db.select().from(schema.plans).where(eq(schema.plans.id, id));
  if (!plan) return reply.status(404).send({ error: "Plan not found" });

  const [run] = await db.insert(schema.analysisRuns).values({
    planId: id,
    adapterMode: process.env.MODEL_ADAPTER || "fixture",
    status: "running",
  }).returning();

  reply.raw.setHeader("Content-Type", "application/x-ndjson");
  reply.raw.setHeader("Transfer-Encoding", "chunked");

  const generator = streamPlanObservations(run.id, plan.normalizedTree as any, plan.isAnalyzed === "true");

  for await (const evt of generator) {
    if (evt.event === "observation_completed") {
      await db.insert(schema.observations).values({
        runId: run.id,
        planId: id,
        category: evt.data.category,
        nodeIds: evt.data.nodeIds,
        title: evt.data.title,
        content: evt.data.content,
      });
    }
    reply.raw.write(JSON.stringify(evt) + "\n");
  }

  await db.update(schema.analysisRuns).set({ status: "completed" }).where(eq(schema.analysisRuns.id, run.id));
  reply.raw.end();
});

// Serve frontend
const webDist = path.join(__dirname, "../../web/dist");
if (fs.existsSync(webDist)) {
  await app.register(fastifyStatic, { root: webDist, prefix: "/" });
  app.setNotFoundHandler((req, reply) => reply.sendFile("index.html"));
}

const port = Number(process.env.PORT) || 3000;
await initDb();
await app.listen({ port, host: "0.0.0.0" });
console.log(`SQL Lens Server running on port ${port}`);
