# SQL Lens

AI-powered PostgreSQL query-plan explainer with interactive node trees and streaming observations.

## Overview

SQL Lens parses `EXPLAIN (FORMAT JSON)` or `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` query plans from PostgreSQL, visualizes the execution hierarchy as an interactive tree, and streams evidence-linked AI observations directly beside each plan node.

### Features
- **Visual Plan Tree**: Expandable node tree displaying node type, relation/index scans, cost, loops, rows, and buffer usage.
- **Evidence-Linked Analysis**: Observations link directly to tree node IDs (`0`, `0.1`, `0.1.0`), highlighting problem nodes (sequential scans, high memory sorts, nested loop blowups).
- **Streaming NDJSON Engine**: Emits typed stream events (`observation_started`, `observation_delta`, `observation_completed`) so findings appear progressively.
- **Dual Adapter Modes**: Includes both an offline deterministic fixture mode and an OpenAI-compatible streaming client.
- **Zero Database Intrusion**: Never connects to your production database; stores only analyzed plans and runs in its own local PostgreSQL instance.

## Quick Start (Docker Compose)

1. Copy environment configuration:
   ```bash
   cp .env.example .env
   ```

2. Start the application:
   ```bash
   docker compose up --build
   ```

3. Access the web interface:
   - URL: [http://localhost:3000](http://localhost:3000)
   - Login: `dba@company.local` / `sql_lens_dba_password`
