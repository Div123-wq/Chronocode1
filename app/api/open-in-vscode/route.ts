import { spawn } from "node:child_process";
import { access, stat } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

async function findWindowsCodeExecutable() {
  const candidates = [
    process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, "Programs", "Microsoft VS Code", "Code.exe")
      : "",
    process.env.ProgramFiles
      ? path.join(process.env.ProgramFiles, "Microsoft VS Code", "Code.exe")
      : "",
    process.env["ProgramFiles(x86)"]
      ? path.join(process.env["ProgramFiles(x86)"], "Microsoft VS Code", "Code.exe")
      : "",
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      continue;
    }
  }

  throw new Error("VS Code was not found in the standard Windows install locations.");
}

function launchDetached(command: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    try {
      const child = spawn(command, args, {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      });
      child.once("error", reject);
      child.once("spawn", () => {
        child.unref();
        resolve();
      });
    } catch (error) {
      reject(error);
    }
  });
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  if (
    !body ||
    typeof body !== "object" ||
    !("repositoryPath" in body) ||
    typeof body.repositoryPath !== "string" ||
    !body.repositoryPath.trim()
  ) {
    return NextResponse.json(
      { error: "A repository path is required." },
      { status: 400 },
    );
  }

  const repositoryPath = path.resolve(body.repositoryPath.trim());
  try {
    const repositoryStat = await stat(repositoryPath);
    if (!repositoryStat.isDirectory()) {
      return NextResponse.json(
        { error: "The repository path must be a folder." },
        { status: 400 },
      );
    }
  } catch {
    return NextResponse.json(
      { error: "The repository folder could not be found or accessed." },
      { status: 400 },
    );
  }

  let command: string;
  let args: string[];
  try {
    if (process.platform === "win32") {
      command = await findWindowsCodeExecutable();
      args = ["--reuse-window", repositoryPath];
    } else if (process.platform === "darwin") {
      command = "open";
      args = ["-a", "Visual Studio Code", repositoryPath];
    } else {
      command = "code";
      args = ["--reuse-window", repositoryPath];
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "The VS Code executable could not be located.";
    return NextResponse.json({ error: message }, { status: 500 });
  }

  try {
    await launchDetached(command, args);
    return NextResponse.json({ opened: true });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "The operating system could not open VS Code.";
    return NextResponse.json(
      { error: `Unable to open VS Code: ${message}` },
      { status: 500 },
    );
  }
}
