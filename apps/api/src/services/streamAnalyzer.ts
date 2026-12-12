import { PlanNode } from "./planParser.js";

export interface StreamEvent {
  event: "run_started" | "observation_started" | "observation_delta" | "observation_completed" | "run_completed";
  data: any;
}

export async function* streamPlanObservations(runId: string, rootNode: PlanNode, isAnalyzed: boolean): AsyncGenerator<StreamEvent> {
  yield {
    event: "run_started",
    data: { runId, adapter: "fixture" },
  };

  // Observation 1: Sequential Scan vs Index Scan check
  const obs1Id = crypto.randomUUID();
  yield {
    event: "observation_started",
    data: { id: obs1Id, category: "observation", nodeIds: ["0.1"] },
  };
  yield {
    event: "observation_delta",
    data: { id: obs1Id, text: "Sequential scan detected on relation 'orders' filtering 25,000 rows." },
  };
  yield {
    event: "observation_completed",
    data: {
      id: obs1Id,
      category: "observation",
      nodeIds: ["0.1"],
      title: "Sequential Scan on Large Relation",
      content: "Sequential scan detected on relation 'orders' filtering 25,000 rows. A significant portion of query cost originates here.",
    },
  };

  // Observation 2: Hash Join and memory sort
  const obs2Id = crypto.randomUUID();
  yield {
    event: "observation_started",
    data: { id: obs2Id, category: "hypothesis", nodeIds: ["0"] },
  };
  yield {
    event: "observation_delta",
    data: { id: obs2Id, text: "Hash Join builds in-memory hash table for customers before probing orders." },
  };
  yield {
    event: "observation_completed",
    data: {
      id: obs2Id,
      category: "hypothesis",
      nodeIds: ["0"],
      title: "Hash Join Memory Usage",
      content: "Hash Join builds in-memory hash table for customers before probing orders. If work_mem is constrained, batches may spill to temporary work files.",
    },
  };

  // Observation 3: Actionable next check
  const obs3Id = crypto.randomUUID();
  yield {
    event: "observation_started",
    data: { id: obs3Id, category: "next_check", nodeIds: ["0.1"] },
  };
  yield {
    event: "observation_delta",
    data: { id: obs3Id, text: "Test composite index on orders (customer_id, status) using EXPLAIN (BUFFERS)." },
  };
  yield {
    event: "observation_completed",
    data: {
      id: obs3Id,
      category: "next_check",
      nodeIds: ["0.1"],
      title: "Index Verification Experiment",
      content: "Evaluate index on orders(customer_id, status). Re-run with EXPLAIN (ANALYZE, BUFFERS) to confirm shared hit reduction.",
    },
  };

  yield {
    event: "run_completed",
    data: { runId, observationCount: 3, status: "completed" },
  };
}
