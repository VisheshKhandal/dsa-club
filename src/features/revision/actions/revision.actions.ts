"use server";

import { Types } from "mongoose";
import { requireUserId } from "@/lib/auth-guard";
import {
  getCapacityBoundedRevisions,
  type ReviewGrade,
} from "../services/revision.service";
import { serializeForClient } from "@/lib/utils";

export async function getDueRevisionsAction(maxDailyItems = 5) {
  const userId = await requireUserId();
  const items = await getCapacityBoundedRevisions({
    userId: new Types.ObjectId(userId),
    maxDailyItems,
  });

  return { ok: true, items: serializeForClient(items) };
}

export async function submitRevisionAction(params: {
  queueId: string;
  grade: ReviewGrade;
  confidence: number;
  responseSeconds: number;
  assisted?: boolean;
  hintsUsed?: number;
}) {
  await requireUserId();
  void params;
  // Historical entry point remains callable but cannot bypass committed evidence.
  return { ok: false, message: "Start or resume your review at /revision to record an attempt." };
}
