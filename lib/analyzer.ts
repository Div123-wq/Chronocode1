import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { parse } from "@babel/parser";

const execFileAsync = promisify(execFile);

const supportedExtensions = new Set([
  ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs",
]);

const excludedDirectories = new Set([
  "node_modules", ".git", ".next", "dist", "build", "coverage",
]);

export type FileMetrics = {
  file: string;
  commits: number;
  additions: number;
  deletions: number;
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
  syntaxErrors: SyntaxError[];
};

export type SyntaxError = {
  line: number;
  column: number;
  message: string;
};

export type ComplexityLocation = {
  line: number;
  endLine: number;
  name: string;
  complexity: number;
  message: string;
};

export type DuplicateLocation = {
  line: number;
  endLine: number;
  repeatedIn: string[];
  occurrences: number;
  snippet: string;
};

export type ConstructLocation = {
  line: number;
  endLine: number;
  kind: "if" | "loop" | "switch" | "catch" | "ternary" | "logical";
  text: string;
  signature: string;
};

export type DuplicateConstructLocation = {
  line: number;
  endLine: number;
  kind: ConstructLocation["kind"];
  text: string;
  repeatedIn: string[];
  occurrences: number;
};

export type AnalysisResult = {
  repository: string;
  analyzedAt: string;
  totalCommits: number;
  totalFiles: number;
  supportedFiles: number;
  contributors: number;
  latestCommit: string;
  weights: { churn: number; complexity: number; activity: number };
  files: FileMetrics[];
  dependencies: DependencyGraph;
};

export type DependencyNode = {
  id: string;
  label: string;
  type: "component" | "api" | "service" | "entity" | "module";
  file?: string;
};

export type DependencyEdge = {
  source: string;
  target: string;
  type: "imports" | "calls" | "uses";
  label?: string;
};

export type DependencyGraph = {
  nodes: DependencyNode[];
  edges: DependencyEdge[];
  unresolved: string[];
};

function normalize(value: number, maximum: number) {
  if (maximum <= 0) return 0;
  return Math.min(1, value / maximum);
}

function isRecentCommit(commitDate: string, cutoff: number) {
  const timestamp = Date.parse(commitDate);
  return Number.isFinite(timestamp) && timestamp >= cutoff;
}

async function runGit(repositoryPath: string, args: string[]) {
  try {
    const { stdout } = await execFileAsync("git", ["-C", repositoryPath, ...args], {
      encoding: "utf8",
      maxBuffer: 20 * 1024 * 1024,
    });
    return stdout.trim();
  } catch (error) {
    const stderr =
      error && typeof error === "object" && "stderr" in error
        ? String(error.stderr)
        : "";
    throw new Error(stderr.trim() || "The selected folder is not a valid Git repository");
  }
}

async function walkFiles(directory: string, root: string, output: string[] = []) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!excludedDirectories.has(entry.name)) {
        await walkFiles(path.join(directory, entry.name), root, output);
      }
    } else if (supportedExtensions.has(path.extname(entry.name).toLowerCase())) {
      output.push(path.relative(root, path.join(directory, entry.name)).replace(/\\/g, "/"));
    }
  }
  return output;
}

function countAstMetrics(source: string, fileName: string) {
  const isJsx = [".jsx", ".tsx"].includes(path.extname(fileName));
  const isTypeScript = [".ts", ".tsx"].includes(path.extname(fileName));
  let complexity = 1;
  let functionCount = 0;
  let maxNesting = 0;
  const complexityLocations: ComplexityLocation[] = [];
  const constructLocations: ConstructLocation[] = [];
  const sourceLines = source.split(/\r?\n/);

  const ast = parse(source, {
    sourceType: "unambiguous",
    plugins: [
      ...(isJsx ? (["jsx"] as const) : []),
      ...(isTypeScript
        ? (["typescript"] as const)
        : []),
    ],
  });

  function visit(node: unknown, nesting = 0) {
    if (!node || typeof node !== "object") return;
    const record = node as Record<string, unknown>;

    const construct = getConstructLocation(record, sourceLines);
    if (construct) {
      const alreadyRecorded = constructLocations.some(
        (location) =>
          location.line === construct.line &&
          location.kind === construct.kind &&
          location.signature === construct.signature,
      );
      if (!alreadyRecorded) constructLocations.push(construct);
    }

    if (
      record.type === "IfStatement" ||
      record.type === "ForStatement" ||
      record.type === "ForInStatement" ||
      record.type === "ForOfStatement" ||
      record.type === "WhileStatement" ||
      record.type === "DoWhileStatement" ||
      record.type === "CatchClause" ||
      record.type === "ConditionalExpression"
    ) {
      complexity += 1;
    }
    if (record.type === "SwitchCase") complexity += 1;
    if (record.type === "LogicalExpression") complexity += 1;
    if (
      record.type === "FunctionDeclaration" ||
      record.type === "FunctionExpression" ||
      record.type === "ArrowFunctionExpression"
    ) {
      functionCount += 1;
      const functionName =
        getFunctionName(record) ||
        (record.type === "ArrowFunctionExpression" ? "arrow function" : "anonymous function");
      const functionComplexity = countNodeComplexity(record.body);
      const line = getNodeStartLine(record);
      const endLine = getNodeEndLine(record);
      if (functionComplexity >= 4 && line > 0) {
        complexityLocations.push({
          line,
          endLine,
          name: functionName,
          complexity: functionComplexity,
          message: `${functionName} has cyclomatic complexity ${functionComplexity}`,
        });
      }
    }

    if (
      record.type === "IfStatement" ||
      record.type === "ForStatement" ||
      record.type === "ForInStatement" ||
      record.type === "ForOfStatement" ||
      record.type === "WhileStatement" ||
      record.type === "DoWhileStatement" ||
      record.type === "SwitchStatement" ||
      record.type === "TryStatement"
    ) {
      nesting += 1;
      maxNesting = Math.max(maxNesting, nesting);
    }

    for (const [key, value] of Object.entries(record)) {
      if (key === "loc" || key === "start" || key === "end") continue;
      if (Array.isArray(value)) {
        for (const child of value) visit(child, nesting);
      } else if (value && typeof value === "object") {
        visit(value, nesting);
      }
    }
  }

  visit(ast);
  complexityLocations.sort((a, b) => b.complexity - a.complexity);
  return {
    linesOfCode: source.split(/\r?\n/).filter((line) => line.trim()).length,
    complexity,
    functionCount,
    maxNesting,
    complexityLocations: complexityLocations.slice(0, 12),
    constructLocations: constructLocations
      .sort((a, b) => a.line - b.line)
      .slice(0, 200),
  };
}

function getConstructLocation(
  record: Record<string, unknown>,
  sourceLines: string[],
): ConstructLocation | null {
  let kind: ConstructLocation["kind"] | null = null;
  if (record.type === "IfStatement") kind = "if";
  if (
    record.type === "ForStatement" ||
    record.type === "ForInStatement" ||
    record.type === "ForOfStatement" ||
    record.type === "WhileStatement" ||
    record.type === "DoWhileStatement"
  ) kind = "loop";
  if (record.type === "SwitchStatement") kind = "switch";
  if (record.type === "CatchClause") kind = "catch";
  if (record.type === "ConditionalExpression") kind = "ternary";
  if (record.type === "LogicalExpression") kind = "logical";
  if (!kind) return null;

  const line = getNodeStartLine(record);
  if (line <= 0) return null;
  const endLine = getNodeEndLine(record);
  const header = sourceLines
    .slice(line - 1, Math.min(endLine, line + 2))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  const text = header || `${kind} construct`;
  const signature = normalizeConstructSignature(text);
  if (signature.length < 3) return null;
  return { line, endLine, kind, text, signature };
}

function normalizeConstructSignature(text: string) {
  return text
    .replace(/["'`][^"'`]*["'`]/g, "$STRING$")
    .replace(/\b\d+(?:\.\d+)?\b/g, "$NUMBER$")
    .replace(/\b[A-Za-z_$][\w$]*\b/g, "$ID$")
    .replace(/\s+/g, "")
    .replace(/\$ID\$/, "$ID")
    .trim();
}

function getFunctionName(record: Record<string, unknown>) {
  const id = record.id;
  if (id && typeof id === "object" && "name" in id) {
    return String((id as Record<string, unknown>).name);
  }
  const key = record.key;
  if (key && typeof key === "object" && "name" in key) {
    return String((key as Record<string, unknown>).name);
  }
  return "";
}

function getNodeStartLine(record: Record<string, unknown>) {
  const loc = record.loc;
  if (loc && typeof loc === "object" && "start" in loc) {
    const start = (loc as Record<string, unknown>).start;
    if (start && typeof start === "object" && "line" in start) {
      return Number(start.line);
    }
  }
  return 0;
}

function getNodeEndLine(record: Record<string, unknown>) {
  const loc = record.loc;
  if (loc && typeof loc === "object" && "end" in loc) {
    const end = (loc as Record<string, unknown>).end;
    if (end && typeof end === "object" && "line" in end) {
      return Number(end.line);
    }
  }
  return getNodeStartLine(record);
}

function countNodeComplexity(root: unknown) {
  let complexity = 1;
  function visit(node: unknown) {
    if (!node || typeof node !== "object") return;
    const record = node as Record<string, unknown>;
    if (
      record.type === "IfStatement" ||
      record.type === "ForStatement" ||
      record.type === "ForInStatement" ||
      record.type === "ForOfStatement" ||
      record.type === "WhileStatement" ||
      record.type === "DoWhileStatement" ||
      record.type === "CatchClause" ||
      record.type === "ConditionalExpression" ||
      record.type === "LogicalExpression"
    ) {
      complexity += 1;
    }
    if (record.type === "SwitchCase") complexity += 1;
    for (const [key, value] of Object.entries(record)) {
      if (key === "loc" || key === "start" || key === "end") continue;
      if (Array.isArray(value)) {
        for (const child of value) visit(child);
      } else if (value && typeof value === "object") {
        visit(value);
      }
    }
  }
  visit(root);
  return complexity;
}

function findDuplicateLocations(sourceByFile: Map<string, string>) {
  const blockSize = 4;
  const groups = new Map<
    string,
    Array<{ file: string; line: number; endLine: number; snippet: string }>
  >();

  for (const [file, source] of sourceByFile) {
    const lines = source.split(/\r?\n/);
    for (let index = 0; index <= lines.length - blockSize; index += 1) {
      const block = lines.slice(index, index + blockSize);
      const normalized = block
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith("//") && !line.startsWith("/*"));
      if (normalized.length < blockSize) continue;
      const signature = normalized.join("\n");
      if (signature.length < 40) continue;
      const occurrences = groups.get(signature) || [];
      occurrences.push({
        file,
        line: index + 1,
        endLine: index + blockSize,
        snippet: block.map((line) => line.trim()).join(" "),
      });
      groups.set(signature, occurrences);
    }
  }

  const result = new Map<string, DuplicateLocation[]>();
  for (const occurrences of groups.values()) {
    const uniqueFiles = new Set(occurrences.map((occurrence) => occurrence.file));
    if (uniqueFiles.size < 2) continue;
    for (const occurrence of occurrences) {
      const repeatedIn = Array.from(uniqueFiles).filter(
        (file) => file !== occurrence.file,
      );
      if (repeatedIn.length === 0) continue;
      const locations = result.get(occurrence.file) || [];
      locations.push({
        line: occurrence.line,
        endLine: occurrence.endLine,
        repeatedIn,
        occurrences: occurrences.length,
        snippet: occurrence.snippet,
      });
      result.set(occurrence.file, locations);
    }
  }

  for (const [file, locations] of result) {
    const unique = new Map<string, DuplicateLocation>();
    for (const location of locations) {
      const key = `${location.line}-${location.endLine}`;
      if (!unique.has(key)) unique.set(key, location);
    }
    result.set(
      file,
      Array.from(unique.values())
        .sort((a, b) => a.line - b.line)
        .slice(0, 20),
    );
  }
  return result;
}

function extractDependencyGraph(
  repositoryPath: string,
  sourceFiles: string[],
  sourceByFile: Map<string, string>,
) {
  const nodes = new Map<string, DependencyNode>();
  const edges: DependencyEdge[] = [];
  const unresolved: string[] = [];

  const addNode = (node: DependencyNode) => {
    if (!nodes.has(node.id)) nodes.set(node.id, node);
  };

  const fileNodeId = (file: string) => `file:${file}`;
  for (const file of sourceFiles) {
    const lower = file.toLowerCase();
    const type: DependencyNode["type"] =
      lower.includes("/components/")
        || lower.endsWith("page.tsx")
        || lower.endsWith("layout.tsx")
        ? "component"
        : lower.includes("/api/")
          || lower.includes("route.")
          ? "api"
          : lower.includes("/service")
            || lower.includes("service.")
            ? "service"
            : "module";
    addNode({ id: fileNodeId(file), label: file, type, file });
  }

  for (const [file, source] of sourceByFile) {
    const sourceId = fileNodeId(file);
    const importPattern =
      /(?:from\s*|require\(\s*)["']([^"']+)["']\)?/g;
    let match: RegExpExecArray | null;
    while ((match = importPattern.exec(source)) !== null) {
      const specifier = match[1];
      if (!specifier.startsWith(".")) continue;
      const resolved = resolveLocalImport(
        repositoryPath,
        file,
        specifier,
        sourceFiles,
      );
      if (resolved) {
        edges.push({
          source: sourceId,
          target: fileNodeId(resolved),
          type: "imports",
          label: "imports",
        });
      } else {
        unresolved.push(`${file}: unresolved import ${specifier}`);
      }
    }

    const routePattern =
      /\b(?:app|router)\.(get|post|put|patch|delete)\s*\(\s*[`"']([^`"']+)[`"']/gi;
    while ((match = routePattern.exec(source)) !== null) {
      const [, method, route] = match;
      const id = `api:${method.toUpperCase()} ${route}`;
      addNode({ id, label: `${method.toUpperCase()} ${route}`, type: "api", file });
      edges.push({
        source: sourceId,
        target: id,
        type: "calls",
        label: method.toUpperCase(),
      });
    }

    const urlPattern =
      /(?:fetch|axios(?:\.(?:get|post|put|patch|delete))?)\s*\(?\s*[`"']([^`"']+)/gi;
    while ((match = urlPattern.exec(source)) !== null) {
      const url = match[1];
      const existingApi = Array.from(nodes.values()).find(
        (node) =>
          node.type === "api"
          && node.label.includes(url),
      );
      if (existingApi) {
        edges.push({
          source: sourceId,
          target: existingApi.id,
          type: "calls",
          label: "calls",
        });
      } else {
        unresolved.push(`${file}: unresolved endpoint ${url}`);
      }
    }

    const entityPatterns = [
      /\b(?:model|@Entity|entity)\s+([A-Z][A-Za-z0-9_]*)/gi,
      /\b(?:prisma|sequelize|mongoose)\.([A-Z][A-Za-z0-9_]*)/gi,
      /\bclass\s+([A-Z][A-Za-z0-9_]*)\s+extends\s+(?:Model|Entity)\b/g,
    ];
    for (const pattern of entityPatterns) {
      while ((match = pattern.exec(source)) !== null) {
        const name = match[1];
        const id = `entity:${name}`;
        addNode({ id, label: name, type: "entity", file });
        edges.push({
          source: sourceId,
          target: id,
          type: "uses",
          label: "uses",
        });
      }
    }
  }

  return {
    nodes: Array.from(nodes.values()),
    edges,
    unresolved: Array.from(new Set(unresolved)).slice(0, 100),
  };
}

function resolveLocalImport(
  repositoryPath: string,
  sourceFile: string,
  specifier: string,
  sourceFiles: string[],
) {
  const sourceDirectory = path.posix.dirname(sourceFile);
  const normalizedSpecifier = specifier.replace(/\\/g, "/");
  const base = path.posix.normalize(
    path.posix.join(sourceDirectory, normalizedSpecifier),
  );
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
    `${base}/index.js`,
    `${base}/index.jsx`,
  ];
  return candidates.find((candidate) =>
    sourceFiles.includes(candidate.replace(/^\.\//, "")),
  );
}

function findDuplicateConstructLocations(
  constructLocationsByFile: Map<string, ConstructLocation[]>,
) {
  const groups = new Map<
    string,
    Array<{ file: string; location: ConstructLocation }>
  >();

  for (const [file, locations] of constructLocationsByFile) {
    for (const location of locations) {
      const key = `${location.kind}:${location.signature}`;
      const occurrences = groups.get(key) || [];
      occurrences.push({ file, location });
      groups.set(key, occurrences);
    }
  }

  const result = new Map<string, DuplicateConstructLocation[]>();
  for (const occurrences of groups.values()) {
    if (occurrences.length < 2) continue;
    const allFiles = Array.from(new Set(occurrences.map(({ file }) => file)));
    if (allFiles.length === 1 && occurrences.length < 2) continue;

    for (const occurrence of occurrences) {
      const repeatedIn = allFiles.filter((file) => file !== occurrence.file);
      if (repeatedIn.length === 0) {
        repeatedIn.push("the same file");
      }
      const locations = result.get(occurrence.file) || [];
      locations.push({
        line: occurrence.location.line,
        endLine: occurrence.location.endLine,
        kind: occurrence.location.kind,
        text: occurrence.location.text,
        repeatedIn,
        occurrences: occurrences.length,
      });
      result.set(occurrence.file, locations);
    }
  }

  for (const [file, locations] of result) {
    const unique = new Map<string, DuplicateConstructLocation>();
    for (const location of locations) {
      const key = `${location.line}-${location.kind}-${location.text}`;
      if (!unique.has(key)) unique.set(key, location);
    }
    result.set(
      file,
      Array.from(unique.values())
        .sort((a, b) => a.line - b.line)
        .slice(0, 50),
    );
  }
  return result;
}

export async function analyzeRepository(
  repositoryPath: string,
  sourceOverrides: Record<string, string> = {},
): Promise<AnalysisResult> {
  const absolutePath = path.resolve(repositoryPath.trim());
  await runGit(absolutePath, ["rev-parse", "--is-inside-work-tree"]);

  const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
  const numstat = await runGit(
    absolutePath,
    ["log", "--all", "--format=%x1e%H%x1f%aI%x1f%an", "--numstat", "--date=iso"],
  );

  const churn = new Map<
    string,
    { commits: Set<string>; additions: number; deletions: number; recentCommits: number; contributors: Set<string> }
  >();

  let currentCommit = "";
  let currentAuthor = "";
  let currentDate = "";
  for (const line of numstat.split(/\r?\n/)) {
    if (line.includes("\u001e")) {
      const [, commitData = ""] = line.split("\u001e");
      const [commitHash = "", date = "", author = ""] = commitData.split("\u001f");
      currentCommit = commitHash;
      currentDate = date;
      currentAuthor = author;
      continue;
    }
    if (!line.trim()) continue;
    const match = line.match(/^(\d+|-)\t(\d+|-)\t(.+)$/);
    if (!match) continue;
    const [, addedText, deletedText, file] = match;
    const additions = addedText === "-" ? 0 : Number(addedText);
    const deletions = deletedText === "-" ? 0 : Number(deletedText);
    const metrics = churn.get(file) || {
      commits: new Set<string>(),
      additions: 0,
      deletions: 0,
      recentCommits: 0,
      contributors: new Set<string>(),
    };
    metrics.commits.add(`${currentCommit}:${file}`);
    metrics.additions += additions;
    metrics.deletions += deletions;
    metrics.contributors.add(currentAuthor);
    if (isRecentCommit(currentDate, cutoff)) metrics.recentCommits += 1;
    churn.set(file, metrics);
  }

  const latestCommit = await runGit(
    absolutePath,
    ["log", "-1", "--format=%h %s"],
  );
  const commitCount = Number(
    await runGit(absolutePath, ["rev-list", "--all", "--count"]),
  );
  const authorCount = await runGit(
    absolutePath,
    ["log", "--all", "--format=%an"],
  );
  const contributorCount = new Set(
    authorCount.split(/\r?\n/).filter(Boolean),
  ).size;

  const overrides = new Map<string, string>();
  for (const [file, source] of Object.entries(sourceOverrides)) {
    const normalizedFile = path.posix.normalize(file.replace(/\\/g, "/"));
    if (
      path.win32.isAbsolute(file) ||
      path.posix.isAbsolute(normalizedFile) ||
      normalizedFile === ".." ||
      normalizedFile.startsWith("../") ||
      normalizedFile === "." ||
      !supportedExtensions.has(path.extname(normalizedFile).toLowerCase())
    ) {
      throw new Error(`Invalid source override path: ${file}`);
    }
    if (source.length > 1_000_000) {
      throw new Error(`Source override is too large: ${file}`);
    }
    overrides.set(normalizedFile, source);
  }

  const sourceFiles = Array.from(
    new Set([
      ...(await walkFiles(absolutePath, absolutePath)),
      ...overrides.keys(),
    ]),
  );
  const fileMetrics: FileMetrics[] = [];
  const sourceByFile = new Map<string, string>();
  const constructLocationsByFile = new Map<string, ConstructLocation[]>();

  for (const file of sourceFiles) {
    const gitMetrics = churn.get(file) || {
      commits: new Set<string>(),
      additions: 0,
      deletions: 0,
      recentCommits: 0,
      contributors: new Set<string>(),
    };
    let astMetrics = {
      linesOfCode: 0,
      complexity: 1,
      functionCount: 0,
      maxNesting: 0,
      complexityLocations: [] as ComplexityLocation[],
      constructLocations: [] as ConstructLocation[],
    };
    const syntaxErrors: SyntaxError[] = [];
    try {
      const sourceOverride = overrides.get(file);
      const source =
        sourceOverride !== undefined
          ? sourceOverride
          : await fs.readFile(path.join(absolutePath, file), "utf8");
      sourceByFile.set(file, source);
    } catch {
      // Unreadable files are reported with their Git metrics rather than stopping the analysis.
    }
    const source = sourceByFile.get(file);
    if (source !== undefined) {
      try {
        astMetrics = countAstMetrics(source, file);
        constructLocationsByFile.set(file, astMetrics.constructLocations);
      } catch (error) {
        const location =
          error && typeof error === "object" && "loc" in error
            ? (error.loc as { line?: number; column?: number } | undefined)
            : undefined;
        syntaxErrors.push({
          line: Math.max(1, location?.line ?? 1),
          column: Math.max(0, location?.column ?? 0),
          message:
            error instanceof Error ? error.message : "Unable to parse source",
        });
      }
    }

    fileMetrics.push({
      file,
      commits: gitMetrics.commits.size,
      additions: gitMetrics.additions,
      deletions: gitMetrics.deletions,
      churn: gitMetrics.additions + gitMetrics.deletions,
      relativeChurn: gitMetrics.additions + gitMetrics.deletions
        ? (gitMetrics.additions + gitMetrics.deletions) / Math.max(astMetrics.linesOfCode, 1)
        : 0,
      contributors: gitMetrics.contributors.size,
      recentActivity: gitMetrics.recentCommits,
      ...astMetrics,
      attentionScore: 0,
      level: "green",
      normalizedChurn: 0,
      normalizedComplexity: 0,
      normalizedActivity: 0,
      complexityLocations: astMetrics.complexityLocations,
      duplicateLocations: [],
      constructLocations: astMetrics.constructLocations,
      duplicateConstructLocations: [],
      syntaxErrors,
    });
  }

  const duplicateLocations = findDuplicateLocations(sourceByFile);
  for (const file of fileMetrics) {
    file.duplicateLocations = duplicateLocations.get(file.file) || [];
  }

  const duplicateConstructLocations =
    findDuplicateConstructLocations(constructLocationsByFile);
  for (const file of fileMetrics) {
    file.duplicateConstructLocations =
      duplicateConstructLocations.get(file.file) || [];
  }

  const dependencies = extractDependencyGraph(
    absolutePath,
    sourceFiles,
    sourceByFile,
  );

  const weights = { churn: 0.4, complexity: 0.4, activity: 0.2 };
  const maxChurn = Math.max(...fileMetrics.map((file) => file.churn), 1);
  const maxComplexity = Math.max(...fileMetrics.map((file) => file.complexity), 1);
  const maxActivity = Math.max(...fileMetrics.map((file) => file.recentActivity), 1);

  for (const file of fileMetrics) {
    const normalizedChurn = normalize(file.churn, maxChurn);
    const normalizedComplexity = normalize(file.complexity, maxComplexity);
    const normalizedActivity = normalize(file.recentActivity, maxActivity);
    file.normalizedChurn = Math.round(normalizedChurn * 100) / 100;
    file.normalizedComplexity =
      Math.round(normalizedComplexity * 100) / 100;
    file.normalizedActivity =
      Math.round(normalizedActivity * 100) / 100;
    file.attentionScore =
      weights.churn * normalizedChurn +
      weights.complexity * normalizedComplexity +
      weights.activity * normalizedActivity;
    file.attentionScore = Math.round(file.attentionScore * 100) / 100;
    file.level =
      file.attentionScore >= 0.71
        ? "red"
        : file.attentionScore >= 0.4
          ? "yellow"
          : "green";
  }

  fileMetrics.sort((a, b) => b.attentionScore - a.attentionScore);
  return {
    repository: absolutePath,
    analyzedAt: new Date().toISOString(),
    totalCommits: commitCount,
    totalFiles: await fs.readdir(absolutePath).then((entries) => entries.length),
    supportedFiles: fileMetrics.length,
    contributors: contributorCount,
    latestCommit,
    weights,
    files: fileMetrics,
    dependencies,
  };
}
