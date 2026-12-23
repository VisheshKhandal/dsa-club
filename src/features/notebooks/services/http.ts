import { NextResponse } from "next/server";
import { z } from "zod";
export const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0", Vary: "Cookie", "X-Content-Type-Options": "nosniff" };
export function notebookError(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  const status = message === "UNAUTHORIZED" ? 401 : message === "FORBIDDEN" ? 403 : message === "NOT_FOUND" ? 404 : error instanceof z.ZodError ? 400 : 503;
  return NextResponse.json({ error: status === 401 ? "Sign in to read Field Notes." : status === 403 ? "Access denied." : status === 404 ? "These notes are unavailable." : status === 400 ? "Invalid request." : "Field Notes are temporarily unavailable. Please retry." }, { status, headers: PRIVATE_HEADERS });
}
export function requireSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) throw new Error("FORBIDDEN");
}
