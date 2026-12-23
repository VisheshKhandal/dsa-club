import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { MongoClient, ObjectId } from "mongodb";
let state: { password: string; queueId: string; userId: string; uri: string };
test.beforeAll(async () => { state = JSON.parse(await readFile(".notebooks/qa-state.json", "utf8")); });
test.beforeEach(async ({ page, baseURL }) => {
  if (!state.uri.startsWith("mongodb://127.0.0.1:") || !state.uri.includes("field_notes_qa")) throw new Error("Use only the disposable QA database");
  const client = await MongoClient.connect(state.uri), db = client.db();
  try {
    for (const collection of ["reviewsessions", "reviewevidences", "revisionhistories", "learningcommands"])
      await db.collection(collection).deleteMany({ userId: new ObjectId(state.userId) });
    await db.collection("revisionqueues").updateOne({ _id: new ObjectId(state.queueId) }, { $set: { dueAt: new Date(Date.now() - 86400000), state: "due", version: 1, snoozedUntil: null, objectiveKey: null } });
  } finally { await client.close(); }
  const csrf = await (await page.request.get("/api/auth/csrf")).json();
  const login = await page.request.post("/api/auth/callback/credentials", { maxRedirects: 0, form: { csrfToken: csrf.csrfToken, email: "notebook-learner@example.test", password: state.password, callbackUrl: new URL("/revision", baseURL).href } });
  expect(login.status()).toBe(302);
});
test("complete recall survives refresh and pause with backend recap", async ({ page }, info) => {
  const errors: string[] = []; page.on("pageerror", e => errors.push(e.message));
  await page.goto("/revision"); await expect(page.getByRole("heading", { name: "Today’s review", exact: true })).toBeVisible();
  await page.screenshot({ path: `.notebooks/review-${info.project.name}-landing.png`, fullPage: true });
  await page.getByRole("button", { name: "Start review", exact: true }).click();
  await expect(page).toHaveURL(/\/revision\/run\//); const answer = page.getByRole("textbox", { name: "Your reasoning" });
  await answer.fill("Look up target minus current value among previous elements before inserting current index. Expected O(n) time and O(n) space.");
  await expect(page.getByText("Draft saved", { exact: true })).toBeVisible();
  await page.reload(); await expect(answer).toHaveValue(/Look up target/);
  await page.getByRole("button", { name: "Pause", exact: true }).click(); await expect(page.getByRole("heading", { name: "Your place is saved" })).toBeVisible();
  await page.reload(); await page.getByRole("button", { name: "Resume review", exact: true }).click();
  await expect(answer).toHaveValue(/Look up target/);
  await page.screenshot({ path: `.notebooks/review-${info.project.name}-attempt.png`, fullPage: true });
  await page.getByRole("button", { name: "Check answer", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Compare your reasoning" })).toBeVisible();
  await expect(page.getByText("No help was recorded before commitment.", { exact: true })).toBeVisible();
  await page.reload(); await expect(page.getByRole("heading", { name: "Compare your reasoning" })).toBeVisible();
  await page.getByRole("radio", { name: /Good · correct/ }).check();
  await page.screenshot({ path: `.notebooks/review-${info.project.name}-feedback.png`, fullPage: true });
  await page.getByRole("button", { name: "Save outcome & continue", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your review is saved" })).toBeVisible();
  await expect(page.getByText(/1 recalled without recorded help/)).toBeVisible();
  await page.reload(); await expect(page.getByRole("heading", { name: "Your review is saved" })).toBeVisible();
  await page.screenshot({ path: `.notebooks/review-${info.project.name}-recap.png`, fullPage: true });
  const history = await (await page.request.get("/api/v1/review/history")).json(); expect(history.items).toHaveLength(1); expect(history.items[0].assisted).toBe(false);
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
test("hint and explicit miss stay distinct from a skip", async ({ page }) => {
  await page.goto("/revision"); await page.getByRole("button", { name: "Start review", exact: true }).click();
  await page.getByRole("button", { name: "Request a hint", exact: true }).click(); await expect(page.getByText("Hint · assistance recorded")).toBeVisible();
  await page.getByRole("button", { name: "I don’t remember", exact: true }).click();
  await expect(page.getByText("Help was used before commitment.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save outcome & continue", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your review is saved" })).toBeVisible();
  const history = await (await page.request.get("/api/v1/review/history")).json(); expect(history.items[0].grade).toBe(0); expect(history.items[0].assisted).toBe(true);
});
