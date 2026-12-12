import { describe, it, expect } from "vitest";
import { parseAndNormalizePlan } from "../src/services/planParser.js";

describe("SQL Lens PostgreSQL Plan Parser", () => {
  it("parses valid EXPLAIN JSON and assigns stable node IDs", () => {
    const rawJson = JSON.stringify([
      {
        Plan: {
          "Node Type": "Hash Join",
          "Startup Cost": 10.0,
          "Total Cost": 100.0,
          "Plan Rows": 1000,
          "Plan Width": 32,
          Plans: [
            {
              "Node Type": "Seq Scan",
              "Relation Name": "users",
              "Startup Cost": 0.0,
              "Total Cost": 30.0,
              "Plan Rows": 500,
              "Plan Width": 16
            },
            {
              "Node Type": "Index Scan",
              "Relation Name": "orders",
              "Index Name": "orders_user_id_idx",
              "Startup Cost": 0.42,
              "Total Cost": 25.0,
              "Plan Rows": 500,
              "Plan Width": 16
            }
          ]
        }
      }
    ]);

    const { rootNode, isAnalyzed } = parseAndNormalizePlan(rawJson);
    expect(rootNode.id).toBe("0");
    expect(rootNode.nodeType).toBe("Hash Join");
    expect(rootNode.children.length).toBe(2);
    expect(rootNode.children[0].id).toBe("0.0");
    expect(rootNode.children[0].nodeType).toBe("Seq Scan");
    expect(rootNode.children[1].id).toBe("0.1");
    expect(rootNode.children[1].nodeType).toBe("Index Scan");
    expect(isAnalyzed).toBe(false);
  });
});
