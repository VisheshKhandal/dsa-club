import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { mappingSchema, validateDocument } from "./types";
const mapping = mappingSchema.parse(JSON.parse(readFileSync("content/notebooks/mappings.json", "utf8")));
const topics = ["arrays", "strings", "hashing", "two-pointers", "sliding-window", "binary-search", "stack", "queue", "linked-list", "trees", "heap", "graphs", "greedy", "dynamic-programming", "binary-search-tree", "recursion", "tree", "dsa-fundamentals", "trie", "segment-tree", "backtracking", "divide-and-conquer", "sorting-algorithms", "bit-manipulation"];
describe("Complete original PDF coverage", () => {
  it.each(topics)("attaches a complete source document to %s", topic => {
    const matches = mapping.notebooks.filter(n => n.status === "published" && !n.internal && n.associations.some(a => a.type === "topic" && a.slug === topic));
    expect(matches.length).toBeGreaterThan(0);
    for (const n of matches) { expect(n.pageCount).toBeGreaterThan(1); expect(validateDocument(n)).toEqual([]); expect("slices" in n).toBe(false); }
  });
  it("uses each topic's actual standalone PDF as primary", () => {
    const expected = { arrays: "arrays", strings: "strings", "binary-search-tree": "bst", recursion: "recursion", backtracking: "backtracking", "sorting-algorithms": "sorting", trees: "binary-tree", tree: "binary-tree", hashing: "hashing", queue: "queues" };
    for (const [topic, id] of Object.entries(expected)) expect(mapping.notebooks.filter(n => n.associations.some(a => a.type === "topic" && a.slug === topic && a.role === "primary")).map(n => n.id)).toEqual([id]);
  });
  it("publishes every unique learner PDF once, preserves full page counts and excludes audits", () => {
    expect(mapping.notebooks).toHaveLength(24);
    expect(new Set(mapping.notebooks.map(n => n.sourceHash)).size).toBe(24);
    expect(mapping.notebooks.reduce((sum, n) => sum + n.pageCount, 0)).toBe(1224);
    expect(mapping.notebooks.some(n => n.internal || /audit/i.test(n.id))).toBe(false);
    expect(mapping.notebooks.find(n => n.id === "arrays")?.pageCount).toBe(26);
    expect(mapping.notebooks.find(n => n.id === "sorting")?.pageCount).toBe(26);
    expect(mapping.notebooks.find(n => n.id === "34-core-interview-patterns")?.pageCount).toBe(186);
  });
  it("labels genuinely missing standalone sources as shared references", () => {
    for (const topic of ["heap", "graphs", "trie", "bit-manipulation", "segment-tree", "divide-and-conquer"]) {
      const associations = mapping.notebooks.flatMap(n => n.associations.filter(a => a.type === "topic" && a.slug === topic));
      expect(associations.some(a => a.role === "shared" && a.reason.includes("No standalone PDF"))).toBe(true);
    }
  });
});
