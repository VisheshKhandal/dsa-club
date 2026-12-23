import { NextResponse } from "next/server";
import { ZodError } from "zod";
export const reviewHeaders = { "Cache-Control": "private, no-store", Vary: "Cookie" };
export function reviewError(error: unknown) {
  const e = error as { status?: number; message?: string; code?: number; name?: string };
  const databaseFailure = e.code === 20 || /Mongo(ServerSelection|Network|Topology)/.test(e.name || "");
  const status = databaseFailure ? 503 : error instanceof ZodError ? 400 : e.status || (e.message === "NOT_FOUND" ? 404 : /unauthor|authenticat|sign.in/i.test(e.message || "") ? 401 : 400);
  return NextResponse.json({ error: status >= 500 ? "Review could not be saved. Your attempt is preserved; retry shortly." : e.message || "Review is unavailable" }, { status, headers: reviewHeaders });
}
