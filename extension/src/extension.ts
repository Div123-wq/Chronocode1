import * as vscode from "vscode";

type FileMetric = {
  file: string;
  commits: number;
  churn: number;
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

type AnalysisResult = {
  repository: string;
  analyzedAt: string;
  totalCommits: number;
  supportedFiles: number;
  contributors: number;
  files: FileMetric[];
};

const diagnosticCollectionName = "chronocode";

export function activate(context: vscode.ExtensionContext) {
  const diagnostics = vscode.languages.createDiagnosticCollection(
    diagnosticCollectionName,
  );
  context.subscriptions.push(diagnostics);

  const statusBar = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Left,
    100,
  );
  statusBar.command = "chronocode.analyze";
  statusBar.text = "$(pulse) ChronoCode";
  statusBar.tooltip = "Analyze this workspace with ChronoCode";
  statusBar.show();
  context.subscriptions.push(statusBar);

  context.subscriptions.push(
    vscode.commands.registerCommand("chronocode.analyze", async () =>
      analyzeWorkspace(diagnostics, statusBar),
    ),
    vscode.commands.registerCommand("chronocode.clear", () =>
      diagnostics.clear(),
    ),
    vscode.commands.registerCommand("chronocode.openDashboard", () => {
      const serverUrl = vscode.workspace
        .getConfiguration("chronocode")
        .get<string>("serverUrl", "http://localhost:3000");
      void vscode.env.openExternal(vscode.Uri.parse(serverUrl));
    }),
  );

  const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
  if (workspaceFolder) {
    const watcher = vscode.workspace.createFileSystemWatcher(
      "**/*.{js,jsx,ts,tsx,mjs,cjs}",
    );
    let refreshTimer: NodeJS.Timeout | undefined;
    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        void analyzeWorkspace(diagnostics, statusBar);
      }, 1500);
    };
    watcher.onDidChange(scheduleRefresh);
    watcher.onDidCreate(scheduleRefresh);
    watcher.onDidDelete(scheduleRefresh);
    context.subscriptions.push(watcher);

    void analyzeWorkspace(diagnostics, statusBar);
  }
}

export function deactivate() {}

async function analyzeWorkspace(
  diagnostics: vscode.DiagnosticCollection,
  statusBar: vscode.StatusBarItem,
) {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) {
    void vscode.window.showWarningMessage(
      "ChronoCode needs an open workspace folder.",
    );
    return;
  }

  const serverUrl = vscode.workspace
    .getConfiguration("chronocode")
    .get<string>("serverUrl", "http://localhost:3000")
    .replace(/\/$/, "");
  const minimumLevel = vscode.workspace
    .getConfiguration("chronocode")
    .get<"yellow" | "red">("minimumLevel", "yellow");

  statusBar.text = "$(sync~spin) ChronoCode";
  await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Window,
      title: "ChronoCode is analyzing the workspace",
    },
    async () => {
      try {
        const response = await fetch(`${serverUrl}/api/analyze`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ repositoryPath: folder.uri.fsPath }),
        });
        const payload = (await response.json()) as AnalysisResult & {
          error?: string;
        };
        if (!response.ok) {
          throw new Error(payload.error || "ChronoCode analysis failed");
        }

        diagnostics.clear();
        await addDiagnostics(folder, diagnostics, payload, minimumLevel);

        const redCount = payload.files.filter(
          (file) => file.level === "red",
        ).length;
        statusBar.text =
          redCount > 0
            ? `$(error) ChronoCode: ${redCount} hotspots`
            : "$(check) ChronoCode";
        statusBar.tooltip = `${payload.supportedFiles} files analyzed. ${redCount} red hotspots.`;
      } catch (error) {
        statusBar.text = "$(warning) ChronoCode";
        statusBar.tooltip =
          error instanceof Error ? error.message : "ChronoCode analysis failed";
        void vscode.window.showErrorMessage(
          `ChronoCode could not analyze the workspace. Start the dashboard with "npm run dev". ${formatError(error)}`,
        );
      }
    },
  );
}

async function addDiagnostics(
  folder: vscode.WorkspaceFolder,
  diagnostics: vscode.DiagnosticCollection,
  result: AnalysisResult,
  minimumLevel: "yellow" | "red",
) {
  const includeRedOnly = minimumLevel === "red";

  for (const metric of result.files) {
    const uri = vscode.Uri.joinPath(folder.uri, ...metric.file.split("/"));
    let document: vscode.TextDocument;
    try {
      document = await vscode.workspace.openTextDocument(uri);
    } catch {
      continue;
    }

    const fileDiagnostics: vscode.Diagnostic[] = [];

    if (
      metric.level !== "green" &&
      (!includeRedOnly || metric.level === "red")
    ) {
      const firstComplexity = metric.complexityLocations?.[0];
      const line = Math.max(
        0,
        Math.min(document.lineCount - 1, (firstComplexity?.line ?? 1) - 1),
      );
      const range = document.lineAt(line).range;
      const severity =
        metric.level === "red"
          ? vscode.DiagnosticSeverity.Warning
          : vscode.DiagnosticSeverity.Information;
      const message =
        `ChronoCode hotspot: attention ${metric.attentionScore.toFixed(2)}; ` +
        `complexity ${metric.complexity}, churn ${metric.churn}, ` +
        `${metric.functionCount} functions.`;
      const diagnostic = new vscode.Diagnostic(range, message, severity);
      diagnostic.source = "ChronoCode";
      diagnostic.code = `hotspot-${metric.level}`;
      fileDiagnostics.push(diagnostic);
    }

    for (const finding of metric.complexityLocations ?? []) {
      const startLine = Math.max(
        0,
        Math.min(document.lineCount - 1, finding.line - 1),
      );
      const endLine = Math.max(
        startLine,
        Math.min(document.lineCount - 1, finding.endLine - 1),
      );
      const range = new vscode.Range(
        new vscode.Position(startLine, 0),
        document.lineAt(endLine).range.end,
      );
      const diagnostic = new vscode.Diagnostic(
        range,
        `${finding.message}. Consider simplifying this function.`,
        vscode.DiagnosticSeverity.Warning,
      );
      diagnostic.source = "ChronoCode";
      diagnostic.code = "complex-function";
      fileDiagnostics.push(diagnostic);
    }

    for (const finding of metric.constructLocations ?? []) {
      const line = Math.max(
        0,
        Math.min(document.lineCount - 1, finding.line - 1),
      );
      const range = document.lineAt(line).range;
      const diagnostic = new vscode.Diagnostic(
        range,
        `ChronoCode ${finding.kind}: ${finding.text.trim()}`,
        vscode.DiagnosticSeverity.Information,
      );
      diagnostic.source = "ChronoCode";
      diagnostic.code = `complexity-${finding.kind}`;
      fileDiagnostics.push(diagnostic);
    }

    for (const finding of metric.duplicateConstructLocations ?? []) {
      const line = Math.max(
        0,
        Math.min(document.lineCount - 1, finding.line - 1),
      );
      const range = document.lineAt(line).range;
      const diagnostic = new vscode.Diagnostic(
        range,
        `Repeated ${finding.kind}: ${finding.text.trim()} appears ${finding.occurrences} times. Repeated in ${finding.repeatedIn.join(", ")}.`,
        vscode.DiagnosticSeverity.Information,
      );
      diagnostic.source = "ChronoCode";
      diagnostic.code = `duplicate-${finding.kind}`;
      fileDiagnostics.push(diagnostic);
    }

    for (const finding of metric.duplicateLocations ?? []) {
      const startLine = Math.max(
        0,
        Math.min(document.lineCount - 1, finding.line - 1),
      );
      const endLine = Math.max(
        startLine,
        Math.min(document.lineCount - 1, finding.endLine - 1),
      );
      const range = new vscode.Range(
        new vscode.Position(startLine, 0),
        document.lineAt(endLine).range.end,
      );
      const diagnostic = new vscode.Diagnostic(
        range,
        `Repeated code: this block also appears in ${finding.repeatedIn.join(", ")}.`,
        vscode.DiagnosticSeverity.Information,
      );
      diagnostic.source = "ChronoCode";
      diagnostic.code = "duplicate-block";
      fileDiagnostics.push(diagnostic);
    }

    if (fileDiagnostics.length > 0) {
      diagnostics.set(uri, fileDiagnostics);
    } else {
      diagnostics.delete(uri);
    }
  }
}

function formatError(error: unknown) {
  return error instanceof Error ? ` ${error.message}` : "";
}
