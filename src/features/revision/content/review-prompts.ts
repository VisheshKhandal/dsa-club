import type { ReviewPrompt } from "../types";

// Repository-authored reference tasks. No external editorial approval is implied.
// Every prompt states its input contract; subjective explanations are self-assessed.
export const REVIEW_PROMPTS: ReviewPrompt[] = [
  { key: "arrays.index-access", capability: "array_indexing", version: 1, objective: "Explain indexed access and insertion costs", topicSlug: "arrays", activity: "complexity_reasoning", evidenceType: "explanation", minutes: 3,
    question: "For a contiguous array with n elements and spare capacity, compare reading a[i] with inserting at index 0 while preserving order. Explain the time costs and what moves.",
    hint: "An element address can be computed directly. Which elements must move to make room at the front?",
    explanation: "Indexed access is O(1): the address is base + i × element size. Front insertion is O(n), even with spare capacity, because existing elements shift right. Spare capacity avoids reallocation, not shifting.",
    criteria: ["Indexed access is O(1)", "Order-preserving front insertion shifts n elements: O(n)", "Spare capacity does not remove shifting"], source: "Array storage contract", provenance: "DSA Club repository-authored reference" },
  { key: "two-pointers.elimination", capability: "two_pointers_invariant", version: 1, objective: "Justify a safe pointer movement", topicSlug: "two-pointers", activity: "concept_recall", evidenceType: "boundary_reasoning", minutes: 3,
    question: "A sorted array has inward pointers L < R. If a[L] + a[R] < target, which pointer can move without losing a possible solution? Explain which candidates are eliminated.",
    hint: "a[R] is the largest remaining partner for a[L].",
    explanation: "Increase L. For every k ≤ R, a[L] + a[k] ≤ a[L] + a[R] < target, so no remaining partner can work with this L. Sorted order justifies eliminating it.",
    criteria: ["Move L right", "All remaining partners for the old L are too small", "The proof depends on sorted order"], source: "Sorted pair-sum elimination", provenance: "DSA Club repository-authored reference" },
  { key: "sliding-window.boundary", capability: "sliding_window_boundary", version: 1, objective: "Maintain a valid distinct-character window", topicSlug: "sliding-window", activity: "dry_run", evidenceType: "boundary_reasoning", minutes: 4,
    question: "Find the longest substring with at most two distinct characters. Trace the window over 'eceba'. After adding 'b', how must the left boundary move, and what is the best length?",
    hint: "Decrement outgoing character counts; remove a key only when its count reaches zero.",
    explanation: "After 'ece', best = 3. Adding 'b' gives three distinct characters. Remove the first e (still three), then c, leaving 'eb' with two distinct characters and L = 2. Adding a requires removing e, leaving 'ba'. The best length remains 3.",
    criteria: ["Shrink while distinct count exceeds two", "Removing one occurrence of e does not remove its key", "After b the window is eb; best length is 3"], source: "At-most-K distinct window", provenance: "DSA Club repository-authored reference" },
  { key: "binary-search.boundary", capability: "binary_search_boundary", version: 1, objective: "Preserve a lower-bound search invariant", topicSlug: "binary-search", activity: "mistake_correction", evidenceType: "boundary_reasoning", minutes: 3,
    question: "Lower bound uses [lo, hi), initially [0, n). If a[mid] ≥ x, should hi become mid or mid - 1? Choose the safe update.",
    options: [{ key: "a", text: "hi = mid" }, { key: "b", text: "hi = mid - 1" }, { key: "c", text: "lo = mid" }], correctOption: "a",
    hint: "mid may itself be the first element at least x.",
    explanation: "Set hi = mid. The boundary may equal mid. If a[mid] < x, set lo = mid + 1. The half-open convention terminates at lo = hi, which may be n when no qualifying value exists.",
    criteria: ["Preserve mid as a possible boundary", "Return n when no element qualifies"], source: "Half-open lower bound", provenance: "DSA Club repository-authored reference" },
  { key: "hashing.complement", capability: "hash_lookup_distinct_indices", version: 1, objective: "Reconstruct distinct-index complement lookup", topicSlug: "hashing", activity: "approach_reconstruction", evidenceType: "explanation", minutes: 3,
    question: "For unsorted Two Sum, reconstruct a one-pass hash-map approach. Why should complement lookup happen before inserting the current element? Include expected time and extra space.",
    hint: "Consider a single element equal to target / 2.",
    explanation: "For each index i, look up target - a[i] among earlier elements, then insert a[i] → i. Lookup before insertion prevents reusing the same index. Expected O(n) time and O(n) extra space; worst-case hash behavior can be worse.",
    criteria: ["Look up complement among prior elements", "Do not reuse the same index", "Expected O(n) time and O(n) extra space"], source: "Two Sum hash lookup", provenance: "DSA Club repository-authored reference" },
  { key: "kadane.nonempty", capability: "nonempty_maximum_subarray", version: 1, objective: "Respect the nonempty-subarray contract", topicSlug: "arrays", activity: "changed_constraints", evidenceType: "variant_transfer", minutes: 3,
    question: "A maximum-subarray routine resets negative running sums to zero and initializes best = 0. For [-5, -2, -8], what goes wrong if a nonempty answer is required? State correct initialization and recurrence.",
    hint: "The empty subarray has sum zero, but it is excluded by the contract.",
    explanation: "Returning zero incorrectly chooses an empty subarray. Initialize ending = best = a[0], then ending = max(a[i], ending + a[i]) and best = max(best, ending). The answer is -2. The array must be nonempty.",
    criteria: ["Answer -2, not zero", "Initialize from the first element", "Keep ending-here separate from best-so-far"], source: "Nonempty maximum subarray", provenance: "DSA Club repository-authored reference" },
  { key: "pattern.contiguous", capability: "positive_sum_window", version: 1, objective: "Identify the monotonic window contract", topicSlug: "sliding-window", activity: "pattern_identification", evidenceType: "recognition", minutes: 2,
    question: "All array values are strictly positive. Find the shortest contiguous subarray with sum at least S > 0. Which approach uses the monotonic effect of adding and removing values?",
    options: [{ key: "a", text: "Expand a window; while its sum reaches S, record its length and shrink left" }, { key: "b", text: "Sort values and choose the largest ones" }, { key: "c", text: "Stop at the first valid prefix" }], correctOption: "a",
    hint: "With positive values, expanding only increases the sum, and shrinking only decreases it.",
    explanation: "A variable-size sliding window works. Expand right; while sum ≥ S, update the shortest length and remove the left value. Sorting destroys contiguity. Negative values invalidate this simple monotonic argument.",
    criteria: ["Preserve contiguity", "Use positivity to justify monotonic movement"], source: "Positive-sum window contract", provenance: "DSA Club repository-authored reference" },
];

// Explicit source mappings, never keyword guesses. Mission resolution uses its linked pattern.
const mappings: Record<string, string> = {
  "topic:arrays": "arrays.index-access", "topic:two-pointers": "two-pointers.elimination",
  "topic:sliding-window": "sliding-window.boundary", "topic:binary-search": "binary-search.boundary", "topic:hashing": "hashing.complement",
  "pattern:sliding-window": "sliding-window.boundary",
  "pattern:variable-size-sliding-window": "pattern.contiguous", "pattern:two-pointers": "two-pointers.elimination",
  "pattern:sorting-two-pointers": "two-pointers.elimination", "pattern:binary-search": "binary-search.boundary",
  "pattern:kadanes-algorithm": "kadane.nonempty", "pattern:kadane": "kadane.nonempty",
  "problem:maximum-subarray": "kadane.nonempty", "problem:two-sum": "hashing.complement", "problem:two-sum-ii-input-array-is-sorted": "two-pointers.elimination",
};

export function mappedPrompt(type: string, slug: string, objectiveKey?: string | null) {
  return REVIEW_PROMPTS.find(p => p.key === (objectiveKey || mappings[`${type}:${slug}`])) ?? null;
}

export function synthesizeReviewPrompt(
  type: string,
  source: Record<string, any>,
  topicSlug?: string
): ReviewPrompt | null {
  if (!source || !source.slug) return null;
  const slug = String(source.slug);
  const nameOrTitle = String(source.name || source.title || slug);

  if (type === "topic") {
    return {
      key: `topic:${slug}`,
      capability: `${slug.replaceAll("-", "_")}_fundamentals`,
      version: 1,
      objective: `Explain the core concepts and invariants of ${nameOrTitle}`,
      topicSlug: slug,
      activity: "concept_recall",
      evidenceType: "explanation",
      minutes: 3,
      question: `For the topic "${nameOrTitle}":\n\nExplain the foundational mental model and memory/computational mechanics. What core operations does it optimize, what key invariants must be preserved, and what are its standard time and space complexities?`,
      hint: "Focus on how data is laid out, the cost of primary operations (lookups, insertions, deletions), and how it compares to alternative data structures.",
      explanation:
        (source.description ? String(source.description).trim() : "") ||
        `Core principles, invariant requirements, and operational characteristics of ${nameOrTitle}.`,
      criteria: [
        `Explains the foundational concept and memory model of ${nameOrTitle}`,
        `States primary time and space complexities`,
        `Identifies key invariants and boundary conditions`,
      ],
      source: `${nameOrTitle} Reference`,
      provenance: "DSA Club Topic Reference",
    };
  }

  if (type === "pattern") {
    const keywords = Array.isArray(source.signalKeywords)
      ? source.signalKeywords.filter(Boolean)
      : [];
    const explanationParts = [
      source.whenToUse ? `When to use:\n${source.whenToUse}` : "",
      source.mentalModel ? `Mental model:\n${source.mentalModel}` : "",
      source.description ? `Overview:\n${source.description}` : "",
    ].filter(Boolean);

    return {
      key: `pattern:${slug}`,
      capability: `${slug.replaceAll("-", "_")}_recognition`,
      version: 1,
      objective: `Identify recognition signals and invariant maintenance for ${nameOrTitle}`,
      topicSlug: topicSlug || "algorithms",
      activity: "pattern_identification",
      evidenceType: "recognition",
      minutes: 3,
      question: `For the pattern "${nameOrTitle}":\n\nWhat specific problem signals, input constraints, or keywords indicate that this pattern is optimal? Describe how you advance state (pointers, window boundaries, or recurrence) without missing valid solutions.`,
      hint: keywords.length
        ? `Common signal keywords: ${keywords.slice(0, 3).join(", ")}.`
        : "Think about the monotonic properties or structural constraints that justify eliminating suboptimal states.",
      explanation:
        explanationParts.join("\n\n") ||
        `${nameOrTitle} pattern recognition, invariant execution, and edge case management.`,
      criteria: [
        `Identifies key trigger signals (${keywords.slice(0, 3).join(", ") || "problem constraints and keywords"})`,
        `Explains state progression invariant and state transitions`,
        `States trade-offs, space/time complexity, and termination conditions`,
      ],
      source: `${nameOrTitle} Playbook`,
      provenance: "DSA Club Pattern Reference",
    };
  }

  if (type === "problem") {
    const hints = Array.isArray(source.hints) ? source.hints : [];
    const firstHint = hints.find((h: any) => h?.content)?.content;
    const commonMistakes = Array.isArray(source.commonMistakes)
      ? source.commonMistakes.filter(Boolean)
      : [];
    const explanationParts = [
      source.thinkingDirection ? `Thinking Direction:\n${source.thinkingDirection}` : "",
      commonMistakes.length ? `Common Mistakes to Avoid:\n${commonMistakes.map((m: string) => `• ${m}`).join("\n")}` : "",
      source.summary ? `Problem Summary:\n${source.summary}` : "",
    ].filter(Boolean);

    return {
      key: `problem:${slug}`,
      capability: `${slug.replaceAll("-", "_")}_approach`,
      version: 1,
      objective: `Reconstruct approach and invariants for "${nameOrTitle}"`,
      topicSlug: topicSlug || "practice",
      activity: source.dryRunPrompt ? "dry_run" : "approach_reconstruction",
      evidenceType: "boundary_reasoning",
      minutes: 4,
      question: source.dryRunPrompt
        ? `Problem: ${nameOrTitle}\n\n${source.summary || ""}\n\nDry-run Challenge:\n${source.dryRunPrompt}\n\nTrace your approach and state the required time and space complexities.`
        : `Problem: ${nameOrTitle}\n\n${source.summary || ""}\n\nReconstruct the optimal algorithmic approach from first principles. How do you recognize the optimal pattern, what invariant do you maintain, and what are the time and space complexities?`,
      hint:
        firstHint ||
        (source.thinkingDirection ? String(source.thinkingDirection).slice(0, 160) : "") ||
        "Consider the constraints and which invariant simplifies the search space.",
      explanation:
        explanationParts.join("\n\n") ||
        `Optimal algorithmic approach, thinking direction, and complexity analysis for ${nameOrTitle}.`,
      criteria: [
        `Reconstructs optimal algorithmic approach`,
        `States accurate time and space complexities`,
        commonMistakes.length
          ? `Avoids pitfall: ${commonMistakes[0]}`
          : `Handles base cases and boundary constraints`,
      ],
      source: `${nameOrTitle} Reference`,
      provenance: "DSA Club Problem Reference",
    };
  }

  if (type === "mission") {
    const steps = Array.isArray(source.steps) ? source.steps : [];
    const stepHighlights = steps
      .filter((s: any) => s?.content)
      .slice(0, 3)
      .map((s: any) => `• ${s.kind}: ${String(s.content).slice(0, 120)}`);

    return {
      key: `mission:${slug}`,
      capability: `${slug.replaceAll("-", "_")}_takeaways`,
      version: 1,
      objective: `Recall key takeaways and mental models from "${nameOrTitle}"`,
      topicSlug: topicSlug || "curriculum",
      activity: "concept_recall",
      evidenceType: "retention",
      minutes: 3,
      question: `Mission: ${nameOrTitle}\n\n${source.description || ""}\n\nWhat are the primary algorithmic takeaways and mental models you acquired in this mission? State the key invariants and any common pitfalls to watch out for.`,
      hint: "Reflect on the progressive concept and practice stages covered in this mission.",
      explanation: [
        source.description ? String(source.description).trim() : "",
        stepHighlights.length ? `Key Stages:\n${stepHighlights.join("\n")}` : "",
      ]
        .filter(Boolean)
        .join("\n\n") || `Core takeaways and mental models from ${nameOrTitle}.`,
      criteria: [
        `States the primary concept or technique mastered`,
        `Explains when and how to apply this approach`,
        `Identifies key invariants and boundary conditions`,
      ],
      source: `${nameOrTitle} Mission Log`,
      provenance: "DSA Club Mission Reference",
    };
  }

  return null;
}
