"use client";

import { FormEvent, useState } from "react";
import { createVsCodeUri } from "@/lib/vscode";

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
  normalizedChurn: number;
  normalizedComplexity: number;
  normalizedActivity: number;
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
  const [activeSection, setActiveSection] = useState("Overview");
  const [fileSearch, setFileSearch] = useState("");
  const [openingEditor, setOpeningEditor] = useState(false);
  const [editorStatus, setEditorStatus] = useState("");

  function navigateToSection(section: "Overview" | "Hotspots" | "Dependencies" | "Files" | "Settings") {
    setActiveSection(section);

    if (section === "Files") {
      setLevelFilter("all");
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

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

  async function openRepositoryInVsCode() {
    if (!analysis) return;

    setOpeningEditor(true);
    setEditorStatus("");
    setError("");
    try {
      const response = await fetch("/api/open-in-vscode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repositoryPath: analysis.repository }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to open VS Code.");
      setEditorStatus("VS Code launch requested.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to open VS Code.");
    } finally {
      setOpeningEditor(false);
    }
  }

  const visibleFiles =
    analysis?.files.filter(
      (file) => levelFilter === "all" || file.level === levelFilter,
    ) || [];
  const searchedFiles = analysis?.files.filter((file) =>
    file.file.toLowerCase().includes(fileSearch.trim().toLowerCase()),
  ) || [];
  const impactedNodes = selectedDependency && analysis
    ? getImpactNodes(analysis.dependencies, selectedDependency)
    : [];
  const riskCounts = analysis
    ? {
        red: analysis.files.filter((file) => file.level === "red").length,
        yellow: analysis.files.filter((file) => file.level === "yellow").length,
        green: analysis.files.filter((file) => file.level === "green").length,
      }
    : { red: 0, yellow: 0, green: 0 };
  const healthScore = analysis
    ? Math.max(
        0,
        Math.round(
          100 -
            (analysis.files.reduce(
              (sum, file) => sum + file.attentionScore,
              0,
            ) /
              Math.max(analysis.files.length, 1)) *
              100,
        ),
      )
    : 0;
  const chartFiles = analysis?.files.slice(0, 8).reverse() || [];
  const chartPoints = chartFiles
    .map((file, index) => {
      const x = chartFiles.length === 1 ? 0 : (index / (chartFiles.length - 1)) * 600;
      const y = 150 - file.attentionScore * 125;
      return `${x},${y}`;
    })
    .join(" ");
  const fileNodes =
    analysis?.dependencies.nodes.filter((node) => node.type === "module" || node.file) ||
    [];
  const graphNodes = fileNodes.slice(0, 20);
  const graphPositions = new Map(
    graphNodes.map((node, index) => {
      const columns = 4;
      const x = 110 + (index % columns) * 220;
      const y = 75 + Math.floor(index / columns) * 110;
      return [node.id, { x, y }];
    }),
  );

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <span className="brand-mark">C</span>
          <div>
            <strong>ChronoCode</strong>
            <small>Code Intelligence</small>
          </div>
        </div>
        <nav className="sidebar-nav" aria-label="Dashboard navigation">
          {([
            ["Overview", "▦"],
            ["Hotspots", "⌁"],
            ["Dependencies", "⌘"],
            ["Files", "◫"],
            ["Settings", "⚙"],
          ] as const).map(([section, icon]) => (
            <button
              type="button"
              key={section}
              className={activeSection === section ? "active" : ""}
              onClick={() => navigateToSection(section)}
            >
              <span>{icon}</span>{section}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <span className="connection-dot" />
          <div>
            <strong>Local engine</strong>
            <small>Connected</small>
          </div>
        </div>
      </aside>
      <header className="topbar">
        <div>
          <span className="breadcrumb">Workspace / Repository health</span>
        </div>
        <div className="topbar-actions">
          <button type="button" className="icon-button" title="Notifications">◉</button>
          <span className="status"><i /> Local analysis</span>
          <div className="avatar">CC</div>
        </div>
      </header>

      <section className="content">
        <form
          id="repository-settings"
          className="analyze-form"
          style={{
            display:
              activeSection === "Overview" ||
              activeSection === "Settings" ||
              !analysis
                ? undefined
                : "none",
          }}
          onSubmit={analyze}
        >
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

        {analysis && activeSection === "Settings" && (
          <>
            <section className="page-heading section-heading">
              <div>
                <p className="eyebrow">Workspace preferences</p>
                <h1>Settings</h1>
                <span className="repo-path">Manage your local analysis and editor workflow.</span>
              </div>
            </section>
            <section className="settings-grid settings-features">
              <article className="panel settings-feature">
                <span className="settings-icon">↻</span>
                <div>
                  <p className="eyebrow">Analysis</p>
                  <h2>Refresh repository insights</h2>
                  <p>Run the local analyzer again to update hotspots, file findings, and dependencies.</p>
                  <button type="button" onClick={() => void analyze()} disabled={loading}>
                    {loading ? "Analyzing..." : "Run analysis"}
                  </button>
                </div>
              </article>
              <article className="panel settings-feature">
                <span className="settings-icon">⌘</span>
                <div>
                  <p className="eyebrow">Editor workflow</p>
                  <h2>Open repository in VS Code</h2>
                  <p>Open the analyzed workspace in VS Code to inspect source files and diagnostics.</p>
                  <button
                    type="button"
                    className="settings-action"
                    onClick={() => void openRepositoryInVsCode()}
                    disabled={openingEditor}
                  >
                    {openingEditor ? "Opening..." : "Open in VS Code"}
                  </button>
                  {editorStatus && <small role="status">{editorStatus}</small>}
                </div>
              </article>
              <article className="panel settings-feature">
                <span className="settings-icon">●</span>
                <div>
                  <p className="eyebrow">Privacy</p>
                  <h2>Local analysis only</h2>
                  <p>Repository analysis runs on this machine. Source code is not uploaded by the dashboard.</p>
                  <small>Last analyzed {new Date(analysis.analyzedAt).toLocaleString()}</small>
                </div>
              </article>
            </section>
          </>
        )}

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
            <section
              id="repository-overview"
              className="page-heading"
              style={{ display: activeSection === "Overview" ? undefined : "none" }}
            >
              <div>
                <p className="eyebrow">Repository overview</p>
                <h1>{analysis.repository.split(/[\\/]/).pop()}</h1>
                <span className="repo-path">{analysis.repository}</span>
              </div>
              <span className="updated">
                Updated {new Date(analysis.analyzedAt).toLocaleTimeString()}
              </span>
            </section>

            {(activeSection === "Hotspots" || activeSection === "Files" || activeSection === "Dependencies") && (
              <section className="page-heading section-heading">
                <div>
                  <p className="eyebrow">
                    {activeSection === "Hotspots" ? "Risk discovery" : activeSection === "Files" ? "Repository browser" : "Static relationship map"}
                  </p>
                  <h1>{activeSection}</h1>
                  <span className="repo-path">
                    {activeSection === "Hotspots"
                      ? "Compare code churn and complexity to find files that need attention."
                      : activeSection === "Files"
                        ? "Inspect file metrics, exact findings, and the attention score breakdown."
                        : "Explore imports and relationships between files in this repository."}
                  </span>
                </div>
              </section>
            )}

            <section
              className="metrics"
              style={{ display: activeSection === "Overview" ? undefined : "none" }}
            >
              <article className="metric-card">
                <div className="metric-top"><span>Code health</span><small className="metric-badge positive">Live</small></div>
                <strong>{healthScore}</strong>
                <div className="metric-progress"><i style={{ width: `${healthScore}%` }} /></div>
                <small>Composite repository score</small>
              </article>
              <article className="metric-card">
                <div className="metric-top"><span>Supported files</span><small>JS / TS</small></div>
                <strong>{analysis.supportedFiles}</strong>
                <small>{analysis.files.reduce((sum, file) => sum + file.linesOfCode, 0).toLocaleString()} lines analyzed</small>
              </article>
              <article className="metric-card">
                <div className="metric-top"><span>Commits</span><small>History</small></div>
                <strong>{analysis.totalCommits}</strong>
                <small>{analysis.contributors} contributors</small>
              </article>
              <article className="metric-card">
                <div className="metric-top"><span>At-risk files</span><small className="metric-badge danger">Action</small></div>
                <strong>{riskCounts.red + riskCounts.yellow}</strong>
                <small>{riskCounts.red} red · {riskCounts.yellow} yellow</small>
              </article>
            </section>

            <section
              className="analytics-grid"
              style={{ display: activeSection === "Overview" ? undefined : "none" }}
            >
              <article className="panel attention-chart">
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">Repository trend</p>
                    <h2>Attention profile</h2>
                  </div>
                  <span className="chart-period">Top files</span>
                </div>
                <div className="chart-body">
                  <div className="chart-y-axis"><span>1.00</span><span>0.75</span><span>0.50</span><span>0.25</span><span>0.00</span></div>
                  <svg viewBox="0 0 600 150" role="img" aria-label="Attention score chart" preserveAspectRatio="none">
                    <line x1="0" y1="25" x2="600" y2="25" />
                    <line x1="0" y1="56" x2="600" y2="56" />
                    <line x1="0" y1="87" x2="600" y2="87" />
                    <line x1="0" y1="118" x2="600" y2="118" />
                    <polyline points={chartPoints} />
                    {chartFiles.map((file, index) => {
                      const x = chartFiles.length === 1 ? 300 : (index / (chartFiles.length - 1)) * 600;
                      const y = 150 - file.attentionScore * 125;
                      return <circle key={file.file} cx={x} cy={y} r="5"><title>{file.file}: {file.attentionScore.toFixed(2)}</title></circle>;
                    })}
                  </svg>
                  <div className="chart-labels">
                    {chartFiles.map((file) => (
                      <span key={file.file} title={file.file}>{file.file.split("/").pop()}</span>
                    ))}
                  </div>
                </div>
              </article>

              <article className="panel risk-card">
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">Risk distribution</p>
                    <h2>File status</h2>
                  </div>
                </div>
                <div className="risk-body">
                  <div
                    className="risk-donut"
                    style={{
                      background: `conic-gradient(#dc5b64 0 ${riskCounts.red * 100 / Math.max(analysis.files.length, 1)}%, #d79a25 0 ${ (riskCounts.red + riskCounts.yellow) * 100 / Math.max(analysis.files.length, 1)}%, #2da66f 0 100%)`,
                    }}
                  >
                    <div><strong>{analysis.files.length}</strong><span>files</span></div>
                  </div>
                  <div className="risk-legend">
                    <div><i className="red" /><span>Investigate</span><strong>{riskCounts.red}</strong></div>
                    <div><i className="yellow" /><span>Review</span><strong>{riskCounts.yellow}</strong></div>
                    <div><i className="green" /><span>Low risk</span><strong>{riskCounts.green}</strong></div>
                  </div>
                </div>
              </article>
            </section>

            <section
              id="hotspots-section"
              className={`dashboard-grid ${activeSection === "Hotspots" ? "hotspot-view" : ""}`}
              style={{
                display:
                  activeSection === "Hotspots" ||
                  activeSection === "Files"
                    ? undefined
                    : "none",
              }}
            >
              <article className="panel hotspots" style={{ display: activeSection === "Hotspots" ? undefined : "none" }}>
                <div className="panel-heading" style={{ display: activeSection === "Hotspots" ? undefined : "none" }}>
                  <div>
                    <p className="eyebrow">Attention ranking</p>
                    <h2>Hotspot map</h2>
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
                <div className="hotspot-graph-wrap" style={{ display: activeSection === "Hotspots" ? undefined : "none" }}>
                  <div className="hotspot-graph-heading">
                    <span>Complexity</span>
                    <small>Higher churn →</small>
                  </div>
                  <svg className="hotspot-graph" viewBox="0 0 760 310" role="img" aria-label="Files plotted by code churn and complexity">
                    {[0, 1, 2, 3, 4].map((line) => (
                      <g key={line}>
                        <line x1="54" y1={36 + line * 54} x2="730" y2={36 + line * 54} className="hotspot-gridline" />
                        <line x1={54 + line * 169} y1="36" x2={54 + line * 169} y2="252" className="hotspot-gridline" />
                      </g>
                    ))}
                    <line x1="54" y1="252" x2="730" y2="252" className="hotspot-axis" />
                    <line x1="54" y1="36" x2="54" y2="252" className="hotspot-axis" />
                    {visibleFiles.map((file) => {
                      const x = 62 + Math.max(0, Math.min(1, file.normalizedChurn)) * 650;
                      const y = 244 - Math.max(0, Math.min(1, file.normalizedComplexity)) * 194;
                      return (
                        <g
                          key={file.file}
                          className={`hotspot-point ${file.level}${selectedFile?.file === file.file ? " selected" : ""}`}
                          onClick={() => setSelectedFile(file)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              setSelectedFile(file);
                            }
                          }}
                          role="button"
                          tabIndex={0}
                          aria-label={`${file.file}, churn ${file.churn}, complexity ${file.complexity}, attention ${file.attentionScore.toFixed(2)}`}
                          transform={`translate(${x},${y})`}
                        >
                          <title>{`${file.file} · churn ${file.churn} · complexity ${file.complexity} · attention ${file.attentionScore.toFixed(2)}`}</title>
                          <circle r={selectedFile?.file === file.file ? 8 : 6} />
                        </g>
                      );
                    })}
                    <text x="54" y="280" className="hotspot-axis-label">Low churn</text>
                    <text x="730" y="280" textAnchor="end" className="hotspot-axis-label">High churn</text>
                    <text x="42" y="44" textAnchor="end" className="hotspot-axis-label">High</text>
                    <text x="42" y="250" textAnchor="end" className="hotspot-axis-label">Low</text>
                  </svg>
                  <div className="hotspot-legend">
                    <span><i className="red" /> High attention</span>
                    <span><i className="yellow" /> Review</span>
                    <span><i className="green" /> Low attention</span>
                    <button type="button" onClick={() => navigateToSection("Files")} disabled={!selectedFile}>
                      View selected file
                    </button>
                  </div>
                </div>
                <div className="table" style={{ display: activeSection === "Hotspots" ? undefined : "none" }}>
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

              <article className="panel file-browser" style={{ display: activeSection === "Files" ? undefined : "none" }}>
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">Analyzed source</p>
                    <h2>Files</h2>
                  </div>
                  <input
                    type="search"
                    value={fileSearch}
                    onChange={(event) => setFileSearch(event.target.value)}
                    placeholder="Search files"
                    aria-label="Search files"
                  />
                </div>
                <div className="table">
                  <div className="table-head">
                    <span>File</span><span>Score</span><span>Churn</span><span>Complexity</span>
                  </div>
                  {searchedFiles.slice(0, 100).map((file) => (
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
                  {searchedFiles.length === 0 && <div className="no-results">No files match your search.</div>}
                </div>
                {searchedFiles.length > 100 && (
                  <p className="file-list-note">Showing the first 100 matches. Refine your search to see other files.</p>
                )}
              </article>

              <aside className="panel detail" style={{ display: activeSection === "Files" ? undefined : "none" }}>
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
                    <div className="attention-breakdown">
                      <h3>Attention calculation</h3>
                      <div>
                        <span>Churn</span>
                        <strong>{selectedFile.normalizedChurn.toFixed(2)}</strong>
                        <small>× {Math.round(analysis.weights.churn * 100)}%</small>
                      </div>
                      <div>
                        <span>Complexity</span>
                        <strong>{selectedFile.normalizedComplexity.toFixed(2)}</strong>
                        <small>× {Math.round(analysis.weights.complexity * 100)}%</small>
                      </div>
                      <div>
                        <span>Recent activity</span>
                        <strong>{selectedFile.normalizedActivity.toFixed(2)}</strong>
                        <small>× {Math.round(analysis.weights.activity * 100)}%</small>
                      </div>
                      <code>
                        H = {(
                          analysis.weights.churn * selectedFile.normalizedChurn +
                          analysis.weights.complexity * selectedFile.normalizedComplexity +
                          analysis.weights.activity * selectedFile.normalizedActivity
                        ).toFixed(2)}
                      </code>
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
                              const absoluteFile = `${analysis.repository}/${selectedFile.file}`;
                              window.location.href = createVsCodeUri(absoluteFile, finding.line);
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
                              const absoluteFile = `${analysis.repository}/${selectedFile.file}`;
                              window.location.href = createVsCodeUri(absoluteFile, finding.line);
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
                              const absoluteFile = `${analysis.repository}/${selectedFile.file}`;
                              window.location.href = createVsCodeUri(absoluteFile, finding.line);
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
              <section
                id="dependencies-section"
                className="panel dependency-panel"
                style={{
                  display:
                    activeSection === "Dependencies"
                      ? undefined
                      : "none",
                }}
              >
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
                  {graphNodes.length > 0 ? (
                    <svg
                      className="dependency-graph"
                      viewBox="0 0 980 420"
                      role="img"
                      aria-label="File dependency relationship graph"
                    >
                      {analysis.dependencies.edges.map((edge, index) => {
                        const source = graphPositions.get(edge.source);
                        const target = graphPositions.get(edge.target);
                        if (!source || !target) return null;
                        const impacted =
                          selectedDependency === edge.source ||
                          selectedDependency === edge.target;
                        return (
                          <line
                            key={`${edge.source}-${edge.target}-${index}`}
                            x1={source.x}
                            y1={source.y}
                            x2={target.x}
                            y2={target.y}
                            className={impacted ? "dependency-edge impacted" : "dependency-edge"}
                          />
                        );
                      })}
                      {graphNodes.map((node) => {
                        const position = graphPositions.get(node.id);
                        if (!position) return null;
                        const selected = selectedDependency === node.id;
                        const impacted = impactedNodes.some(
                          (impactedNode) => impactedNode.id === node.id,
                        );
                        return (
                          <g
                            key={node.id}
                            className={[
                              "graph-node",
                              selected ? "selected" : "",
                              impacted ? "impacted" : "",
                            ].join(" ")}
                            transform={`translate(${position.x},${position.y})`}
                            onClick={() => setSelectedDependency(node.id)}
                            role="button"
                            tabIndex={0}
                          >
                            <circle r="24" />
                            <text textAnchor="middle" dy="-30">
                              {node.label.split("/").pop()?.slice(0, 18)}
                            </text>
                            <text textAnchor="middle" dy="5" className="graph-node-icon">
                              {node.type === "api" ? "API" : "{}"}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  ) : (
                    <div className="dependency-empty">
                      No supported file relationships were found.
                    </div>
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

          </>
        )}
      </section>
    </main>
  );
}
