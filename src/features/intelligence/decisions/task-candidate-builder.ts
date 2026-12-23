import { getReviewOverview } from "@/features/revision/services/review-selection.service";
import { Types } from "mongoose";
import { connectToDatabase } from "@/lib/db/mongodb";
import { PlanModel } from "../models/plan.model";
import { PlanDayModel, type IPlanDayDocument } from "../models/plan-day.model";
import { PlanTaskModel } from "../models/plan-task.model";
import { PracticeSessionModel } from "@/features/learning/models/practice-session.model";
import { MissionProgressModel, RoadmapModel } from "@/features/learning/models/learning.model";
import { ProblemModel, MissionModel } from "@/features/content/models/content.model";
import { getCachedPublishedTopics } from "@/features/content/services/curriculum-cache";
import { resolveCurrentPlanDay } from "../services/plan-content-resolver";
import type { CandidateAction, CandidateSet } from "./decision.types";

/**
 * Builds the authoritative candidate set for a learner by assembling tasks from
 * today's actionable plan day, the canonical revision queue, and active practice sessions.
 *
 * Hard Filters Enforced:
 * 1. Rejects completed tasks.
 * 2. Rejects tasks belonging to future/non-actionable days.
 * 3. Rejects topic-mismatched tasks.
 * 4. Rejects unavailable/unpublished tasks.
 * 5. Pulls due reviews strictly from RevisionQueueModel (canonical spaced repetition queue).
 */
export async function buildCandidateSet(
  userId: string | Types.ObjectId,
  options?: { availableMinutes?: number }
): Promise<CandidateSet> {
  await connectToDatabase();
  const userObjectId =
    userId instanceof Types.ObjectId ? userId : new Types.ObjectId(userId);

  const availableMinutes = options?.availableMinutes;
  const exclusionReasons: string[] = [];
  let excludedCount = 0;
  const candidates: CandidateAction[] = [];

  // 1. Fetch active plan
  const plan = await PlanModel.findOne({
    userId: userObjectId,
    status: "active",
  });

  let currentDay: IPlanDayDocument | null = null;
  if (plan) {
    const planDays = (await PlanDayModel.find({ planId: plan._id })
      .sort({ dayIndex: 1 })
      .lean()) as unknown as IPlanDayDocument[];

    currentDay = resolveCurrentPlanDay(plan, planDays);
  }

  // 2. Fetch candidate tasks for current actionable plan day if on-plan
  if (plan && currentDay) {
    const rawTasks = await PlanTaskModel.find({
      planId: plan._id,
      planDayId: currentDay._id,
      userId: userObjectId,
    }).sort({ order: 1 });

    for (const task of rawTasks) {
      // Filter 1: Completed tasks
      if (task.status === "completed") {
        excludedCount++;
        continue;
      }

      // Filter 2: Topic Mismatches
      const isMismatched =
        task.validationStatus === "mismatched" ||
        (task.topicSlug && currentDay.topicSlug && task.topicSlug !== currentDay.topicSlug);

      if (isMismatched) {
        excludedCount++;
        exclusionReasons.push(`Task "${task.title}" rejected: topic does not match current day topic.`);
        continue;
      }

      // Filter 3: Unavailable tasks
      if (task.status === "unavailable" || task.validationStatus === "unavailable") {
        excludedCount++;
        exclusionReasons.push(`Task "${task.title}" rejected: content unavailable.`);
        continue;
      }

      const actionType =
        task.entityType === "problem"
          ? "practice"
          : task.entityType === "revision"
          ? "revision"
          : task.entityType === "reflection"
          ? "reflection"
          : task.entityType === "checkpoint"
          ? "checkpoint"
          : "mission";

      const isInProgress = task.status === "in_progress";
      const isRequired = task.required !== false;
      const estimatedMinutes = Number(task.estimatedMinutes || 20);

      // Base priority scoring
      let priorityScore = 100 - task.order * 5;
      if (isInProgress) priorityScore += 50;
      if (isRequired) priorityScore += 20;

      const fitsTimeBudget = availableMinutes !== undefined ? estimatedMinutes <= availableMinutes : true;
      const timeBudgetDeltaMinutes = availableMinutes !== undefined ? estimatedMinutes - availableMinutes : 0;

      candidates.push({
        candidateId: task._id.toString(),
        actionKey: task.taskKey,
        actionType,
        taskId: task._id.toString(),
        entityType: task.entityType,
        entityId: task.entityId ? task.entityId.toString() : null,
        topicId: task.topicId ? task.topicId.toString() : currentDay.topicId?.toString() ?? null,
        topicSlug: task.topicSlug || currentDay.topicSlug,
        topicName: task.topicName || currentDay.topicName,
        title: task.title,
        estimatedMinutes,
        planRelation: task.planRelation || "planned_today",
        targetUrl: task.targetUrl || `/learn/topics/${task.topicSlug || currentDay.topicSlug}`,
        priorityScore,
        reasons: isInProgress ? ["Task in progress from your active plan."] : ["Required task for today's plan commitment."],
        isInProgress,
        isRequired,
        fitsTimeBudget,
        timeBudgetDeltaMinutes,
        reasonCode: isInProgress ? "plan_in_progress" : isRequired ? "plan_required_next" : "plan_optional",
      });
    }
  }

  // Review candidates use the same policy and durations as the Review page.
  const review = await getReviewOverview(String(userObjectId), availableMinutes);
  const first = review.selected[0];
  if (review.activeSession || first) {
    const minutes = review.activeSession ? review.estimatedMinutes || 3 : review.estimatedMinutes;
    candidates.push({
      candidateId: `review-${review.activeSession?.id || first.id}`, actionKey: `review-${review.activeSession?.id || first.id}`,
      actionType: "revision", entityType: "revision", entityId: first?.entityId || review.activeSession!.id,
      topicSlug: first?.topicSlug || "", topicName: first?.topicSlug.replaceAll("-", " ") || "Review",
      title: review.activeSession ? "Resume your saved review" : `Today’s review · ${review.selectedCount} checks`,
      estimatedMinutes: minutes, planRelation: "plan_revision",
      targetUrl: review.activeSession ? `/revision/run/${review.activeSession.id}` : "/revision",
      priorityScore: 85, reasons: [first?.reason || "An unfinished review is saved"],
      isInProgress: Boolean(review.activeSession), isRequired: false,
      fitsTimeBudget: availableMinutes === undefined || minutes <= availableMinutes,
      timeBudgetDeltaMinutes: availableMinutes === undefined ? 0 : minutes - availableMinutes,
      reasonCode: "revision_due",
    });
  }

  // 4. Support Self-Paced Mode when no active plan or all plan tasks complete
  if (candidates.length === 0) {
    // Check in-progress mission progress
    const inProgressMission = await MissionProgressModel.findOne({
      userId: userObjectId,
      status: "in_progress",
    })
      .sort({ updatedAt: -1 })
      .lean();

    if (inProgressMission) {
      const mission = await MissionModel.findById(inProgressMission.missionId)
        .populate("topicId")
        .lean();

      if (mission) {
        const estimatedMinutes = Number(mission.estimatedMinutes || 25);
        const fitsTimeBudget = availableMinutes !== undefined ? estimatedMinutes <= availableMinutes : true;

        candidates.push({
          candidateId: String(mission._id),
          actionKey: String(mission.slug),
          actionType: "mission",
          entityType: "mission",
          entityId: String(mission._id),
          topicSlug: String((mission.topicId as any)?.slug ?? "curriculum"),
          topicName: String((mission.topicId as any)?.name ?? "Learning Path"),
          title: String(mission.title),
          estimatedMinutes,
          planRelation: "outside_plan",
          targetUrl: `/missions/${mission.slug}`,
          priorityScore: 75,
          reasons: ["Resume your in-progress self-paced mission."],
          isInProgress: true,
          isRequired: false,
          fitsTimeBudget,
          reasonCode: "self_paced_mission",
        });
      }
    }

    // Foundational practice problem
    if (candidates.length === 0) {
      const publishedTopics = await getCachedPublishedTopics().catch(() => []);
      const foundationalTopic = (publishedTopics as any[])[0];
      let fallbackProblem = null;
      if (foundationalTopic) {
        fallbackProblem = await ProblemModel.findOne({
          isPublished: true,
          topicIds: foundationalTopic._id,
        })
          .populate("topicIds")
          .lean();
      }
      if (!fallbackProblem) {
        fallbackProblem = await ProblemModel.findOne({ isPublished: true })
          .populate("topicIds")
          .lean();
      }

      if (fallbackProblem) {
        const pTopic = (fallbackProblem.topicIds as any[])?.[0];
        const topicSlug = pTopic?.slug || foundationalTopic?.slug || "arrays";
        const topicName = pTopic?.name || foundationalTopic?.name || "Arrays & Pointers";
        const estimatedMinutes = Number(fallbackProblem.estimatedMinutes || 20);
        const fitsTimeBudget = availableMinutes !== undefined ? estimatedMinutes <= availableMinutes : true;

        candidates.push({
          candidateId: String(fallbackProblem._id),
          actionKey: String(fallbackProblem.slug),
          actionType: "practice",
          entityType: "problem",
          entityId: String(fallbackProblem._id),
          topicSlug,
          topicName,
          title: String(fallbackProblem.title),
          estimatedMinutes,
          planRelation: "outside_plan",
          targetUrl: `/practice/problems/${fallbackProblem.slug}`,
          priorityScore: 60,
          reasons: [`Foundational practice in ${topicName}.`],
          isInProgress: false,
          isRequired: false,
          fitsTimeBudget,
          reasonCode: "self_paced_practice",
        });
      }
    }
  }

  return {
    userId: userObjectId.toString(),
    planId: plan ? plan._id.toString() : null,
    planDayId: currentDay ? currentDay._id.toString() : null,
    currentDayIndex: currentDay?.dayIndex,
    candidates,
    excludedCount,
    exclusionReasons,
  };
}
