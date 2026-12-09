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
  complexityLocations: ComplexityLocation[];
  duplicateLocations: DuplicateLocation[];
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
  };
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

export async function analyzeRepository(repositoryPath: string): Promise<AnalysisResult> {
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

  const sourceFiles = await walkFiles(absolutePath, absolutePath);
  const fileMetrics: FileMetrics[] = [];
  const sourceByFile = new Map<string, string>();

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
    };
    try {
      const source = await fs.readFile(path.join(absolutePath, file), "utf8");
      sourceByFile.set(file, source);
      astMetrics = countAstMetrics(source, file);
    } catch {
      // Unsupported syntax is reported with its Git metrics rather than stopping the analysis.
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
      complexityLocations: astMetrics.complexityLocations,
      duplicateLocations: [],
    });
  }

  const duplicateLocations = findDuplicateLocations(sourceByFile);
  for (const file of fileMetrics) {
    file.duplicateLocations = duplicateLocations.get(file.file) || [];
  }

  const weights = { churn: 0.4, complexity: 0.4, activity: 0.2 };
  const maxChurn = Math.max(...fileMetrics.map((file) => file.churn), 1);
  const maxComplexity = Math.max(...fileMetrics.map((file) => file.complexity), 1);
  const maxActivity = Math.max(...fileMetrics.map((file) => file.recentActivity), 1);

  for (const file of fileMetrics) {
    file.attentionScore =
      weights.churn * normalize(file.churn, maxChurn) +
      weights.complexity * normalize(file.complexity, maxComplexity) +
      weights.activity * normalize(file.recentActivity, maxActivity);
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
  };
}
