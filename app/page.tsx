"use client";

import { FormEvent, useState } from "react";

type FileMetric = {
  file: string;
  commits: number;
  churn: number;
  relativeChurn: number;
  contributors: number;
  recentActivity: number;
  linesOfCode: number;
  complexity: number;
  functionCount: number;
  maxNesting: number;
  attentionScore: number;
  level: "green" | "yellow" | "red";
  complexityLocations: ComplexityLocation[];
  duplicateLocations: DuplicateLocation[];
  constructLocations: ConstructLocation[];
  duplicateConstructLocations: DuplicateConstructLocation[];
};

type ComplexityLocation = {
  line: number;
  endLine: number;
  name: string;
  complexity: number;
  message: string;
};

type DuplicateLocation = {
  line: number;
  endLine: number;
  repeatedIn: string[];
  occurrences: number;
  snippet: string;
};

type ConstructLocation = {
  line: number;
  endLine: number;
  kind: "if" | "loop" | "switch" | "catch" | "ternary" | "logical";
  text: string;
  signature: string;
};

type DuplicateConstructLocation = {
  line: number;
  endLine: number;
  kind: ConstructLocation["kind"];
  text: string;
  repeatedIn: string[];
  occurrences: number;
};

type Analysis = {
  repository: string;
  analyzedAt: string;
  totalCommits: number;
  totalFiles: number;
  supportedFiles: number;
  contributors: number;
  latestCommit: string;
  weights: { churn: number; complexity: number; activity: number };
  files: FileMetric[];
  dependencies: DependencyGraph;
};

function getImpactNodes(graph: DependencyGraph, startId: string) {
  const visited = new Set<string>();
  const queue = [startId];
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || visited.has(current)) continue;
    visited.add(current);
    for (const edge of graph.edges) {
      if (edge.target === current && !visited.has(edge.source)) {
        queue.push(edge.source);
      }
    }
  }
  return graph.nodes.filter((node) => visited.has(node.id));
}

type DependencyNode = {
  id: string;
  label: string;
  type: "component" | "api" | "service" | "entity" | "module";
  file?: string;
};

type DependencyEdge = {
  source: string;
  target: string;
  type: "imports" | "calls" | "uses";
  label?: string;
};

type DependencyGraph = {
  nodes: DependencyNode[];
  edges: DependencyEdge[];
  unresolved: string[];
};

export default function Home() {
  const [repositoryPath, setRepositoryPath] = useState("");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectedFile, setSelectedFile] = useState<FileMetric | null>(null);
  const [levelFilter, setLevelFilter] = useState("all");
  const [selectedDependency, setSelectedDependency] = useState<string | null>(null);

  async function analyze(event?: FormEvent) {
    event?.preventDefault();
    if (!repositoryPath.trim()) {
      setError("Enter the path to a local Git repository.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repositoryPath }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Analysis failed");
      setAnalysis(payload);
      setSelectedFile(payload.files[0] || null);
      setSelectedDependency(payload.dependencies.nodes[0]?.id || null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Analysis failed");
      setAnalysis(null);
      setSelectedFile(null);
    } finally {
      setLoading(false);
    }
  }

  const visibleFiles =
    analysis?.files.filter(
      (file) => levelFilter === "all" || file.level === levelFilter,
    ) || [];
  const impactedNodes = selectedDependency && analysis
    ? getImpactNodes(analysis.dependencies, selectedDependency)
    : [];

  return (
    <main>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">C</span>
          <div>
            <strong>ChronoCode</strong>
            <small>Codebase Health Monitor</small>
          </div>
        </div>
        <span className="status"><i /> Local analysis</span>
      </header>

      <section className="content">
        <form className="analyze-form" onSubmit={analyze}>
          <div>
            <label htmlFor="repository">Repository path</label>
            <input
              id="repository"
              value={repositoryPath}
              onChange={(event) => setRepositoryPath(event.target.value)}
              placeholder="D:\Projects\my-app"
            />
          </div>
          <button type="submit" disabled={loading}>
            {loading ? "Analyzing..." : "Analyze repository"}
          </button>
        </form>

        {error && <div className="error">{error}</div>}

        {!analysis ? (
          <section className="empty-state">
            <div className="pulse">
              <span />
              <span />
              <span />
            </div>
            <h1>Understand your codebase health</h1>
            <p>
              Analyze Git churn and source complexity to rank files that deserve
              additional attention.
            </p>
          </section>
        ) : (
          <>
            <section className="page-heading">
              <div>
                <p className="eyebrow">Repository overview</p>
                <h1>{analysis.repository.split(/[\\/]/).pop()}</h1>
                <span className="repo-path">{analysis.repository}</span>
              </div>
              <span className="updated">
                Updated {new Date(analysis.analyzedAt).toLocaleTimeString()}
              </span>
            </section>

            <section className="metrics">
              <article>
                <span>Commits</span>
                <strong>{analysis.totalCommits}</strong>
                <small>in repository history</small>
              </article>
              <article>
                <span>Supported files</span>
                <strong>{analysis.supportedFiles}</strong>
                <small>JavaScript & TypeScript</small>
              </article>
              <article>
                <span>Contributors</span>
                <strong>{analysis.contributors}</strong>
                <small>Git authors</small>
              </article>
              <article>
                <span>Hotspots</span>
                <strong>{analysis.files.filter((file) => file.level === "red").length}</strong>
                <small>high attention</small>
              </article>
            </section>

            <section className="dashboard-grid">
              <article className="panel hotspots">
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">Attention ranking</p>
                    <h2>Hotspots</h2>
                  </div>
                  <select
                    aria-label="Filter hotspot level"
                    value={levelFilter}
                    onChange={(event) => setLevelFilter(event.target.value)}
                  >
                    <option value="all">All levels</option>
                    <option value="red">Red</option>
                    <option value="yellow">Yellow</option>
                    <option value="green">Green</option>
                  </select>
                </div>
                <div className="table">
                  <div className="table-head">
                    <span>File</span><span>Score</span><span>Churn</span><span>Complexity</span>
                  </div>
                  {visibleFiles.slice(0, 12).map((file) => (
                    <button
                      type="button"
                      key={file.file}
                      className={selectedFile?.file === file.file ? "selected" : ""}
                      onClick={() => setSelectedFile(file)}
                    >
                      <span className="file-name"><i className={file.level} />{file.file}</span>
                      <strong>{file.attentionScore.toFixed(2)}</strong>
                      <span>{file.churn}</span>
                      <span>{file.complexity}</span>
                    </button>
                  ))}
                  {visibleFiles.length === 0 && (
                    <div className="no-results">No files match this filter.</div>
                  )}
                </div>
              </article>

              <aside className="panel detail">
                <p className="eyebrow">File details</p>
                {selectedFile ? (
                  <>
                    <h2 title={selectedFile.file}>{selectedFile.file}</h2>
                    <div className="score-ring" data-level={selectedFile.level}>
                      <strong>{selectedFile.attentionScore.toFixed(2)}</strong>
                      <span>attention</span>
                    </div>
                    <div className="detail-grid">
                      <div><span>Git commits</span><strong>{selectedFile.commits}</strong></div>
                      <div><span>Lines of code</span><strong>{selectedFile.linesOfCode}</strong></div>
                      <div><span>Complexity</span><strong>{selectedFile.complexity}</strong></div>
                      <div><span>Functions</span><strong>{selectedFile.functionCount}</strong></div>
                      <div><span>Max nesting</span><strong>{selectedFile.maxNesting}</strong></div>
                      <div><span>Contributors</span><strong>{selectedFile.contributors}</strong></div>
                    </div>
                    {(selectedFile.complexityLocations?.length ?? 0) > 0 && (
                      <div className="finding-section">
                        <h3>Complex lines</h3>
                        {selectedFile.complexityLocations.map((finding) => (
                          <button
                            type="button"
                            className="finding"
                            key={`${finding.line}-${finding.name}`}
                            onClick={() => {
                              const separator = analysis.repository.includes("\\") ? "\\" : "/";
                              const absoluteFile = `${analysis.repository}${separator}${selectedFile.file.replace(/\//g, separator)}`;
                              window.location.href = `vscode://file/${absoluteFile}:${finding.line}`;
                            }}
                          >
                            <span>Line {finding.line}-{finding.endLine}</span>
                            <strong>{finding.message}</strong>
                          </button>
                        ))}
                      </div>
                    )}
                    {(selectedFile.constructLocations?.length ?? 0) > 0 && (
                      <div className="finding-section">
                        <h3>Loops and conditions</h3>
                        {selectedFile.constructLocations.slice(0, 12).map((finding) => (
                          <button
                            type="button"
                            className="finding"
                            key={`${finding.line}-${finding.kind}-${finding.signature}`}
                            onClick={() => {
                              const separator = analysis.repository.includes("\\") ? "\\" : "/";
                              const absoluteFile = `${analysis.repository}${separator}${selectedFile.file.replace(/\//g, separator)}`;
                              window.location.href = `vscode://file/${absoluteFile}:${finding.line}`;
                            }}
                          >
                            <span>Line {finding.line} · {finding.kind}</span>
                            <code>{finding.text}</code>
                          </button>
                        ))}
                      </div>
                    )}
                    {(selectedFile.duplicateConstructLocations?.length ?? 0) > 0 && (
                      <div className="finding-section">
                        <h3>Repeated loops and conditions</h3>
                        {selectedFile.duplicateConstructLocations.slice(0, 12).map((finding) => (
                          <button
                            type="button"
                            className="finding duplicate"
                            key={`${finding.line}-${finding.kind}-${finding.text}`}
                            onClick={() => {
                              const separator = analysis.repository.includes("\\") ? "\\" : "/";
                              const absoluteFile = `${analysis.repository}${separator}${selectedFile.file.replace(/\//g, separator)}`;
                              window.location.href = `vscode://file/${absoluteFile}:${finding.line}`;
                            }}
                          >
                            <span>
                              Line {finding.line} · {finding.kind} · {finding.occurrences} occurrences
                            </span>
                            <code>{finding.text}</code>
                            <small>Repeated in: {finding.repeatedIn.join(", ")}</small>
                          </button>
                        ))}
                      </div>
                    )}
                    {(selectedFile.duplicateLocations?.length ?? 0) > 0 && (
                      <div className="finding-section">
                        <h3>Repeated in other files</h3>
                        {selectedFile.duplicateLocations.slice(0, 6).map((finding) => (
                          <div
                            className="finding duplicate"
                            key={`${finding.line}-${finding.snippet}`}
                          >
                            <span>
                              Lines {finding.line}-{finding.endLine} · {finding.occurrences} occurrences
                            </span>
                            <code>{finding.snippet}</code>
                            <small>
                              Also in: {finding.repeatedIn.join(", ")}
                            </small>
                          </div>
                        ))}
                      </div>
                    )}
                    <p className="explanation">
                      Score combines {Math.round(analysis.weights.churn * 100)}% churn,
                      {" "}{Math.round(analysis.weights.complexity * 100)}% complexity,
                      and {Math.round(analysis.weights.activity * 100)}% recent activity.
                    </p>
                  </>
                ) : (
                  <p>Select a file to inspect it.</p>
                )}
              </aside>
            </section>

            {analysis.dependencies.nodes.length > 0 && (
              <section className="panel dependency-panel">
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">Static dependency mapping</p>
                    <h2>Component to API to service to entity</h2>
                  </div>
                  <span className="dependency-count">
                    {analysis.dependencies.edges.length} relationships
                  </span>
                </div>
                <div className="dependency-layout">
                  {(["component", "api", "service", "entity", "module"] as const).map(
                    (type) => {
                      const nodes = analysis.dependencies.nodes.filter(
                        (node) => node.type === type,
                      );
                      if (nodes.length === 0) return null;
                      return (
                        <div className="dependency-column" key={type}>
                          <h3>{type}</h3>
                          {nodes.slice(0, 10).map((node) => (
                            <button
                              type="button"
                              key={node.id}
                              className={
                                selectedDependency === node.id
                                  ? "dependency-node selected"
                                  : impactedNodes.some(
                                      (impacted) => impacted.id === node.id,
                                    )
                                    ? "dependency-node impacted"
                                    : "dependency-node"
                              }
                              onClick={() => setSelectedDependency(node.id)}
                            >
                              {node.label}
                            </button>
                          ))}
                        </div>
                      );
                    },
                  )}
                </div>
                {selectedDependency && (
                  <div className="impact-summary">
                    <strong>Impact analysis</strong>
                    <span>
                      {impactedNodes.length > 1
                        ? `${impactedNodes.length} connected nodes may need review`
                        : "Only this node is currently connected"}
                    </span>
                  </div>
                )}
                {analysis.dependencies.unresolved.length > 0 && (
                  <div className="unresolved-list">
                    <strong>Unresolved static references</strong>
                    {analysis.dependencies.unresolved.slice(0, 5).map((item) => (
                      <span key={item}>{item}</span>
                    ))}
                  </div>
                )}
              </section>
            )}

            {analysis.files.length > 0 && (
              <section className="panel distribution">
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">Complexity view</p>
                    <h2>Attention distribution</h2>
                  </div>
                </div>
                <div className="bars">
                  {analysis.files.slice(0, 10).map((file) => (
                    <button
                      type="button"
                      key={file.file}
                      title={`${file.file}: ${file.attentionScore.toFixed(2)} attention`}
                      onClick={() => setSelectedFile(file)}
                    >
                      <span
                        className="bar"
                        style={{ height: `${Math.max(8, file.attentionScore * 150)}px` }}
                        data-level={file.level}
                      />
                      <small>{file.file.split("/").pop()}</small>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </section>
    </main>
  );
}
