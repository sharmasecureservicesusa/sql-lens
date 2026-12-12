import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Database, Play, Sparkles, CheckCircle, AlertTriangle, Layers, ArrowRight } from "lucide-react";

export function App() {
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [pasteModal, setPasteModal] = useState<boolean>(false);
  const [planTitle, setPlanTitle] = useState<string>("");
  const [planJson, setPlanJson] = useState<string>("");
  const [streamingObservations, setStreamingObservations] = useState<any[]>([]);
  const [highlightedNodeId, setHighlightedNodeId] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);

  const queryClient = useQueryClient();

  const { data: plans = [] } = useQuery({
    queryKey: ["plans"],
    queryFn: async () => {
      const res = await fetch("/api/plans");
      return res.json();
    }
  });

  const { data: currentPlan } = useQuery({
    queryKey: ["plan", selectedPlanId],
    queryFn: async () => {
      if (!selectedPlanId) return null;
      const res = await fetch(`/api/plans/${selectedPlanId}`);
      return res.json();
    },
    enabled: !!selectedPlanId,
  });

  const startStreamAnalysis = async () => {
    if (!selectedPlanId) return;
    setIsStreaming(true);
    setStreamingObservations([]);

    const res = await fetch(`/api/plans/${selectedPlanId}/analyze`);
    const reader = res.body?.getReader();
    if (!reader) return;

    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const evt = JSON.parse(line);
          if (evt.event === "observation_completed") {
            setStreamingObservations(prev => [...prev, evt.data]);
          }
        } catch (e) {}
      }
    }
    setIsStreaming(false);
    queryClient.invalidateQueries({ queryKey: ["plan", selectedPlanId] });
  };

  const renderTreeNode = (node: any, depth = 0) => {
    if (!node) return null;
    const isHighlighted = highlightedNodeId === node.id;

    return (
      <div key={node.id} style={{ marginLeft: `${depth * 1.5}rem` }}>
        <div
          className={`tree-node ${isHighlighted ? "highlighted" : ""}`}
          onClick={() => setHighlightedNodeId(node.id)}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <span className="mono" style={{ color: "var(--accent)", fontSize: "0.8rem", marginRight: "0.5rem" }}>
                #{node.id}
              </span>
              <strong>{node.nodeType}</strong>
              {node.relationName && (
                <span style={{ color: "var(--warning)", marginLeft: "0.5rem" }}>
                  on {node.relationName}
                </span>
              )}
            </div>
            <div className="mono" style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>
              cost={node.startupCost}..{node.totalCost} | rows={node.planRows}
            </div>
          </div>
        </div>
        {node.children?.map((c: any) => renderTreeNode(c, depth + 1))}
      </div>
    );
  };

  return (
    <div>
      <nav className="nav">
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <Database color="#38bdf8" size={24} />
          <h1 style={{ fontSize: "1.25rem", fontWeight: 700 }}>SQL Lens</h1>
        </div>
      </nav>

      <main className="container">
        {!selectedPlanId ? (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem" }}>
              <h2>PostgreSQL Query Plans</h2>
              <button className="btn" onClick={() => setPasteModal(true)}>
                + Paste EXPLAIN Plan
              </button>
            </div>

            <div className="card">
              {plans.length === 0 ? (
                <p style={{ textAlign: "center", padding: "2rem", color: "var(--text-secondary)" }}>
                  No plans saved. Click "+ Paste EXPLAIN Plan" to get started.
                </p>
              ) : (
                plans.map((p: any) => (
                  <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "1rem 0", borderBottom: "1px solid var(--border)" }}>
                    <div>
                      <h3 style={{ color: "var(--accent)", cursor: "pointer" }} onClick={() => setSelectedPlanId(p.id)}>
                        {p.title}
                      </h3>
                      <p className="mono" style={{ fontSize: "0.8rem", color: "var(--text-secondary)" }}>
                        {p.queryText || "EXPLAIN (FORMAT JSON)"}
                      </p>
                    </div>
                    <button className="btn btn-secondary" onClick={() => setSelectedPlanId(p.id)}>
                      Inspect Plan Tree
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          <div>
            <button className="btn btn-secondary" style={{ padding: "0.25rem 0.5rem", fontSize: "0.8rem", marginBottom: "1rem" }} onClick={() => setSelectedPlanId(null)}>
              ← Back to Plan List
            </button>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem" }}>
              <div>
                <h2>{currentPlan?.title}</h2>
                <p className="mono" style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>{currentPlan?.queryText}</p>
              </div>
              <button className="btn" disabled={isStreaming} onClick={startStreamAnalysis}>
                <Sparkles size={16} /> {isStreaming ? "Streaming Analysis..." : "Stream AI Analysis"}
              </button>
            </div>

            <div className="split-view">
              <div>
                <div className="card">
                  <h3>Execution Plan Hierarchy</h3>
                  <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)", marginBottom: "1rem" }}>
                    Click any node to view evidence or filter observations.
                  </p>
                  {renderTreeNode(currentPlan?.normalizedTree)}
                </div>
              </div>

              <div>
                <div className="card">
                  <h3>Evidence-Linked Observations</h3>
                  {((streamingObservations.length === 0) && (!currentPlan?.observations || currentPlan.observations.length === 0)) ? (
                    <p style={{ textAlign: "center", padding: "2rem", color: "var(--text-secondary)" }}>
                      Click "Stream AI Analysis" to generate observations tied to plan nodes.
                    </p>
                  ) : (
                    (streamingObservations.length > 0 ? streamingObservations : currentPlan?.observations)?.map((obs: any, idx: number) => (
                      <div key={idx} style={{ padding: "1rem", background: "#070a12", borderRadius: "6px", marginBottom: "1rem", border: "1px solid var(--border)" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.5rem" }}>
                          <span className={`badge badge-${obs.category}`}>{obs.category}</span>
                          <span
                            className="mono"
                            style={{ color: "var(--accent)", cursor: "pointer", fontSize: "0.8rem" }}
                            onClick={() => setHighlightedNodeId(obs.nodeIds?.[0])}
                          >
                            Tied to Node #{obs.nodeIds?.join(", ")}
                          </span>
                        </div>
                        <h4 style={{ marginBottom: "0.25rem" }}>{obs.title}</h4>
                        <p style={{ fontSize: "0.85rem", color: "var(--text-secondary)" }}>{obs.content}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {pasteModal && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50 }}>
            <div className="card" style={{ width: "100%", maxWidth: "550px" }}>
              <h3 style={{ marginBottom: "1rem" }}>Paste PostgreSQL Query Plan</h3>
              <div style={{ marginBottom: "1rem" }}>
                <label style={{ display: "block", fontSize: "0.85rem", color: "var(--text-secondary)", marginBottom: "0.25rem" }}>Plan Title</label>
                <input className="input" placeholder="e.g. Orders report index check" value={planTitle} onChange={e => setPlanTitle(e.target.value)} />
              </div>
              <div style={{ marginBottom: "1.5rem" }}>
                <label style={{ display: "block", fontSize: "0.85rem", color: "var(--text-secondary)", marginBottom: "0.25rem" }}>EXPLAIN (FORMAT JSON) Output</label>
                <textarea className="input mono" rows={6} placeholder="Paste JSON plan here..." value={planJson} onChange={e => setPlanJson(e.target.value)} />
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem" }}>
                <button className="btn btn-secondary" onClick={() => setPasteModal(false)}>Cancel</button>
                <button className="btn" onClick={async () => {
                  const res = await fetch("/api/plans", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ title: planTitle || "Pasted Plan", rawJson: planJson })
                  });
                  const plan = await res.json();
                  queryClient.invalidateQueries({ queryKey: ["plans"] });
                  setPasteModal(false);
                  setSelectedPlanId(plan.id);
                }}>
                  Parse Plan
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
