import * as vscode from "vscode";
import * as path from "node:path";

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
  syntaxErrors?: SyntaxError[];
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

type SyntaxError = {
  line: number;
  column: number;
  message: string;
};

type SourceOverrides = Record<string, string>;

type FindingSeverity = "error" | "warning" | "info";

type InlineFinding = {
  range: vscode.Range;
  severity: FindingSeverity;
  label: string;
  message: string;
};

const supportedSourceExtensions = new Set([
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".mjs",
  ".cjs",
]);

export function activate(context: vscode.ExtensionContext) {
  const findingsByUri = new Map<string, InlineFinding[]>();
  const decorations = {
    error: vscode.window.createTextEditorDecorationType({
      after: {
        color: new vscode.ThemeColor("editorError.foreground"),
        fontStyle: "italic",
        margin: "0 0 0 1em",
      },
    }),
    warning: vscode.window.createTextEditorDecorationType({
      after: {
        color: new vscode.ThemeColor("editorWarning.foreground"),
        fontStyle: "italic",
        margin: "0 0 0 1em",
      },
    }),
    info: vscode.window.createTextEditorDecorationType({
      after: {
        color: new vscode.ThemeColor("editorInfo.foreground"),
        fontStyle: "italic",
        margin: "0 0 0 1em",
      },
    }),
  };
  context.subscriptions.push(...Object.values(decorations));

  const showEditorFindings = (editor: vscode.TextEditor | undefined) => {
    if (!editor) return;
    const findings = findingsByUri.get(editor.document.uri.toString()) ?? [];
    for (const severity of ["error", "warning", "info"] as const) {
      editor.setDecorations(
        decorations[severity],
        findings
          .filter((finding) => finding.severity === severity)
          .map((finding) => ({
            range: editor.document.validateRange(finding.range),
            hoverMessage: finding.message,
            renderOptions: {
              after: { contentText: finding.label },
            },
          })),
      );
    }
  };

  const clearEditorFindings = () => {
    findingsByUri.clear();
    for (const editor of vscode.window.visibleTextEditors) {
      showEditorFindings(editor);
    }
  };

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
      analyzeWorkspace(
        findingsByUri,
        showEditorFindings,
        statusBar,
        true,
      ),
    ),
    vscode.commands.registerCommand("chronocode.clear", clearEditorFindings),
    vscode.commands.registerCommand("chronocode.openDashboard", () => {
      const serverUrl = vscode.workspace
        .getConfiguration("chronocode")
        .get<string>("serverUrl", "http://localhost:3000");
      void vscode.env.openExternal(vscode.Uri.parse(serverUrl));
    }),
    vscode.window.onDidChangeActiveTextEditor(showEditorFindings),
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
        void analyzeWorkspace(
          findingsByUri,
          showEditorFindings,
          statusBar,
        );
      }, 1500);
    };
    watcher.onDidChange(scheduleRefresh);
    watcher.onDidCreate(scheduleRefresh);
    watcher.onDidDelete(scheduleRefresh);
    context.subscriptions.push(watcher);

    context.subscriptions.push(
      vscode.workspace.onDidChangeTextDocument((event) => {
        if (
          event.document.uri.scheme === "file" &&
          vscode.workspace.getWorkspaceFolder(event.document.uri)?.uri.toString() ===
            workspaceFolder.uri.toString() &&
          supportedSourceExtensions.has(
            path.extname(event.document.uri.fsPath).toLowerCase(),
          ) &&
          isLoopbackServer(getServerUrl())
        ) {
          scheduleRefresh();
        }
      }),
    );
    context.subscriptions.push({
      dispose: () => {
        if (refreshTimer) clearTimeout(refreshTimer);
      },
    });

    void analyzeWorkspace(
      findingsByUri,
      showEditorFindings,
      statusBar,
    );
  }
}

export function deactivate() {}

async function analyzeWorkspace(
  findingsByUri: Map<string, InlineFinding[]>,
  showEditorFindings: (editor: vscode.TextEditor | undefined) => void,
  statusBar: vscode.StatusBarItem,
  showError = false,
) {
  const analysisId = ++latestAnalysisId;
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) {
    void vscode.window.showWarningMessage(
      "ChronoCode needs an open workspace folder.",
    );
    return;
  }

  const serverUrl = getServerUrl();
  const minimumLevel = vscode.workspace
    .getConfiguration("chronocode")
    .get<"yellow" | "red">("minimumLevel", "yellow");

  statusBar.text = "$(sync~spin) ChronoCode";
  const runAnalysis = async () => {
    try {
      const response = await fetch(`${serverUrl}/api/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repositoryPath: folder.uri.fsPath,
          ...(isLoopbackServer(serverUrl)
            ? { sourceOverrides: getDirtySourceOverrides(folder) }
            : {}),
        }),
      });
      const payload = (await response.json()) as AnalysisResult & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error || "ChronoCode analysis failed");
      }
      if (analysisId !== latestAnalysisId) return;

      findingsByUri.clear();
      await collectInlineFindings(
        folder,
        findingsByUri,
        payload,
        minimumLevel,
        () => analysisId === latestAnalysisId,
      );
      if (analysisId !== latestAnalysisId) return;
      for (const editor of vscode.window.visibleTextEditors) {
        showEditorFindings(editor);
      }

      const redCount = payload.files.filter(
        (file) => file.level === "red",
      ).length;
      const yellowCount = payload.files.filter(
        (file) => file.level === "yellow",
      ).length;
      const errorCount = payload.files.reduce(
        (count, file) => count + (file.syntaxErrors?.length ?? 0),
        0,
      );
      statusBar.text =
        errorCount > 0
          ? `$(error) ChronoCode: ${errorCount} errors`
          : redCount > 0
            ? `$(error) ChronoCode: ${redCount} hotspots`
            : yellowCount > 0
              ? `$(warning) ChronoCode: ${yellowCount} hotspots`
              : "$(check) ChronoCode";
      statusBar.tooltip =
        `${payload.supportedFiles} files analyzed. ` +
        `${redCount} red and ${yellowCount} yellow hotspots; ` +
        `${errorCount} syntax errors.`;
    } catch (error) {
      if (analysisId !== latestAnalysisId) return;
      statusBar.text = "$(warning) ChronoCode";
      statusBar.tooltip =
        error instanceof Error ? error.message : "ChronoCode analysis failed";
      if (showError) {
        void vscode.window.showErrorMessage(
          `ChronoCode could not analyze the workspace. Start the dashboard with "npm run dev". ${formatError(error)}`,
        );
      }
    }
  };

  if (showError) {
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Window,
        title: "ChronoCode is analyzing the workspace",
      },
      runAnalysis,
    );
  } else {
    await runAnalysis();
  }
}

async function collectInlineFindings(
  folder: vscode.WorkspaceFolder,
  findingsByUri: Map<string, InlineFinding[]>,
  result: AnalysisResult,
  minimumLevel: "yellow" | "red",
  isCurrent: () => boolean,
) {
  const includeRedOnly = minimumLevel === "red";

  for (const metric of result.files) {
    if (!isCurrent()) return;
    const uri = vscode.Uri.joinPath(folder.uri, ...metric.file.split("/"));
    let document: vscode.TextDocument;
    try {
      document =
        vscode.workspace.textDocuments.find(
          (openDocument) => openDocument.uri.toString() === uri.toString(),
        ) ?? (await vscode.workspace.openTextDocument(uri));
    } catch {
      continue;
    }
    if (!isCurrent()) return;

    const fileFindings: InlineFinding[] = [];

    for (const error of metric.syntaxErrors ?? []) {
      const line = Math.max(0, Math.min(document.lineCount - 1, error.line - 1));
      const character = Math.max(
        0,
        Math.min(document.lineAt(line).text.length, error.column),
      );
      fileFindings.push({
        range: new vscode.Range(
          new vscode.Position(line, character),
          new vscode.Position(
            line,
            Math.min(document.lineAt(line).text.length, character + 1),
          ),
        ),
        severity: "error",
        label: "  <- ChronoCode syntax error",
        message: `ChronoCode syntax error: ${error.message}`,
      });
    }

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
      const message =
        `ChronoCode hotspot: attention ${metric.attentionScore.toFixed(2)}; ` +
        `complexity ${metric.complexity}, churn ${metric.churn}, ` +
        `${metric.functionCount} functions.`;
      fileFindings.push({
        range,
        severity: metric.level === "red" ? "error" : "warning",
        label: `  <- ChronoCode ${metric.level} hotspot (${metric.attentionScore.toFixed(2)})`,
        message,
      });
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
      fileFindings.push({
        range,
        severity: "warning",
        label: `  <- ChronoCode complex function (${finding.complexity})`,
        message: `${finding.message}. Consider simplifying this function.`,
      });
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
      fileFindings.push({
        range,
        severity: "info",
        label: "  <- ChronoCode duplicate code",
        message: `Repeated code: this block also appears in ${finding.repeatedIn.join(", ")}.`,
      });
    }

    findingsByUri.set(uri.toString(), fileFindings);
  }
}

function formatError(error: unknown) {
  return error instanceof Error ? ` ${error.message}` : "";
}

let latestAnalysisId = 0;

function getServerUrl() {
  return vscode.workspace
    .getConfiguration("chronocode")
    .get<string>("serverUrl", "http://localhost:3000")
    .replace(/\/$/, "");
}

function isLoopbackServer(serverUrl: string) {
  try {
    const hostname = new URL(serverUrl).hostname.toLowerCase();
    return (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "[::1]" ||
      hostname === "::1"
    );
  } catch {
    return false;
  }
}

function getDirtySourceOverrides(
  folder: vscode.WorkspaceFolder,
): SourceOverrides {
  const overrides: SourceOverrides = {};
  for (const document of vscode.workspace.textDocuments) {
    if (
      !document.isDirty ||
      document.uri.scheme !== "file" ||
      vscode.workspace.getWorkspaceFolder(document.uri)?.uri.toString() !==
        folder.uri.toString() ||
      !supportedSourceExtensions.has(
        path.extname(document.uri.fsPath).toLowerCase(),
      )
    ) {
      continue;
    }

    const relativePath = path.relative(folder.uri.fsPath, document.uri.fsPath);
    if (
      path.isAbsolute(relativePath) ||
      relativePath === ".." ||
      relativePath.startsWith(`..${path.sep}`)
    ) {
      continue;
    }
    overrides[relativePath.split(path.sep).join("/")] = document.getText();
  }
  return overrides;
}
