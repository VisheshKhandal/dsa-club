"use client";
export type ReadingUpdate = { page: number; brightness: number; bookmarked?: boolean; savedPages?: number[] };
const pending = new Map<string, Promise<unknown>>();
export async function readerJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, cache: "no-store" });
  const result = await response.json().catch(() => ({ error: "The notebook service is unavailable. Please retry." }));
  if (!response.ok) throw new Error(result.error || "The notebook could not be loaded."); return result;
}
export async function waitForReadingState(id: string) { await pending.get(id)?.catch(() => {}); }
export function saveReadingState(id: string, input: ReadingUpdate) {
  const task = (pending.get(id) ?? Promise.resolve()).catch(() => {}).then(() => readerJson("/api/notebooks/" + id, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input), keepalive: true, signal: AbortSignal.timeout(15000),
  }));
  pending.set(id, task);
  const clear = () => { if (pending.get(id) === task) pending.delete(id); };
  void task.then(clear, clear); return task;
}
