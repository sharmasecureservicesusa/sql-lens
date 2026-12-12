export interface PlanNode {
  id: string;
  nodeType: string;
  relationName?: string;
  indexName?: string;
  startupCost: number;
  totalCost: number;
  planRows: number;
  planWidth: number;
  actualStartupTime?: number;
  actualTotalTime?: number;
  actualRows?: number;
  actualLoops?: number;
  children: PlanNode[];
}

export function parseAndNormalizePlan(rawJson: string): { rootNode: PlanNode; isAnalyzed: boolean } {
  let parsed: any;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    throw new Error("Invalid JSON plan format");
  }

  // Handle array wrapper output from EXPLAIN (FORMAT JSON)
  const planObj = Array.isArray(parsed) ? parsed[0]?.Plan : parsed.Plan || parsed;
  if (!planObj || !planObj["Node Type"]) {
    throw new Error("Missing top-level Plan node in JSON");
  }

  let isAnalyzed = false;

  function traverse(node: any, prefix: string): PlanNode {
    if (node["Actual Total Time"] !== undefined || node["Actual Rows"] !== undefined) {
      isAnalyzed = true;
    }

    const children: PlanNode[] = [];
    const plans = node.Plans || [];
    plans.forEach((child: any, idx: number) => {
      const childId = prefix === "0" ? `0.${idx}` : `${prefix}.${idx}`;
      children.push(traverse(child, childId));
    });

    return {
      id: prefix,
      nodeType: node["Node Type"],
      relationName: node["Relation Name"],
      indexName: node["Index Name"],
      startupCost: node["Startup Cost"] ?? 0,
      totalCost: node["Total Cost"] ?? 0,
      planRows: node["Plan Rows"] ?? 0,
      planWidth: node["Plan Width"] ?? 0,
      actualStartupTime: node["Actual Startup Time"],
      actualTotalTime: node["Actual Total Time"],
      actualRows: node["Actual Rows"],
      actualLoops: node["Actual Loops"],
      children,
    };
  }

  const rootNode = traverse(planObj, "0");
  return { rootNode, isAnalyzed };
}
