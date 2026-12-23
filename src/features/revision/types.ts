export type ReviewActivity = "concept_recall" | "pattern_identification" | "approach_reconstruction" | "dry_run" | "complexity_reasoning" | "mistake_correction" | "changed_constraints";
export type ReviewPrompt = {
  key: string; version: number; objective: string; topicSlug: string;
  activity: ReviewActivity; evidenceType: "recognition" | "explanation" | "boundary_reasoning" | "retention" | "variant_transfer";
  minutes: number; question: string; hint: string; explanation: string; criteria: string[];
  options?: { key: string; text: string }[]; correctOption?: string;
  source: string; provenance: string;
  capability?: string; contentVersion?: string;
};
export type ReviewCandidate = {
  id: string; entityId: string; entityType: "topic" | "pattern" | "problem" | "mission";
  sourceTitle: string; sourceSlug: string; topicSlug: string; topicId?: string;
  objectiveKey?: string; title: string; activity?: ReviewActivity; minutes: number;
  dueAt: string; intervalDays: number; priority: number; reason: string;
  repair: boolean; required: boolean; planTaskId?: string; available: boolean;
  repairId?: string;
};
export type ReviewOverview = {
  totalDue: number; actionableDue: number; awaitingContent: number; selectedCount: number; remainingCount: number;
  budgetMinutes: number; estimatedMinutes: number; selected: ReviewCandidate[];
  backlog: ReviewCandidate[]; next: { title: string; dueAt: string } | null;
  backlogCursor: string | null;
  activeSession: { id: string; completed: number; total: number } | null;
  timezone: string; hasLearned: boolean;
};
export type ReviewResult = {
  grade: number; assisted: boolean; evaluation: "rubric" | "self_assessed" | "legacy";
  dueAt: string; nextIntervalDays: number; responseSeconds: number;
};
export type ReviewSessionDTO = {
  id: string; status: string; version: number; budgetMinutes: number;
  items: { id: string; queueId: string; title: string; state: string; reason: string; minutes: number; result: ReviewResult | null }[];
  current: null | {
    id: string; queueId: string; draft: string; draftVersion: number; committed: boolean; response: string;
    dontRemember: boolean; assisted: boolean; help: string | null; retry: string; unavailable: boolean;
    prompt: { title: string; question: string; activity: ReviewActivity; minutes: number; options?: { key: string; text: string }[] };
    feedback: null | { explanation: string; criteria: string[]; correct: boolean | null; correctOption?: string; evaluation: "rubric" | "self_assessed"; source: string; sourceType: string; sourceSlug: string };
  };
};
