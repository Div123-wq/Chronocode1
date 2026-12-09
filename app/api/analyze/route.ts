import { NextRequest, NextResponse } from "next/server";
import { analyzeRepository } from "@/lib/analyzer";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    if (!body.repositoryPath || typeof body.repositoryPath !== "string") {
      return NextResponse.json(
        { error: "repositoryPath is required" },
        { status: 400 },
      );
    }

    const result = await analyzeRepository(body.repositoryPath);
    return NextResponse.json(result);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unable to analyze repository";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
