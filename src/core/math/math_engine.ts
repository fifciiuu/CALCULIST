import type { MathProblem, ProblemRequest } from '../types.ts';
import {
  DEEP_CONGRUENCE_MODULI,
  FRACTURED_SCALES_BONUS_SEC,
  MAX_DEDUP_CANDIDATES,
  NETHERCORE_BASE_TIME_SEC,
  NETHERCORE_HERESY_TIME_SEC,
  OVERWORLD_BASE_TIME_SEC,
  OVERWORLD_HERESY_TIME_SEC,
  PROBLEM_HISTORY_LIMIT,
  appendProblemHistory,
  isRepdigit,
  isTrivialOverworldInt,
  rollHeresy,
  type GenCtx,
} from './math_shared.ts';
import {
  buildNethercoreFallbacks,
  generateNethercoreCandidate,
} from './nethercore_math.ts';
import {
  buildOverworldFallbacks,
  generateOverworldCandidate,
} from './overworld_math.ts';

export {
  DEEP_CONGRUENCE_MODULI,
  FRACTURED_SCALES_BONUS_SEC,
  NETHERCORE_BASE_TIME_SEC,
  NETHERCORE_HERESY_TIME_SEC,
  OVERWORLD_BASE_TIME_SEC,
  OVERWORLD_HERESY_TIME_SEC,
  PROBLEM_HISTORY_LIMIT,
  appendProblemHistory,
  isRepdigit,
  isTrivialOverworldInt,
};

export function generateProblem(req: ProblemRequest): MathProblem {
  const { tier, isUltimate } = rollHeresy(req);
  const ctx: GenCtx = {
    difficulty: req.difficulty,
    heresyTier: tier,
    isUltimate,
    isRunicVeil: (req.edictIds ?? []).includes('runic_veil'),
  };
  const recent = (req.historyBuffer ?? []).slice(-PROBLEM_HISTORY_LIMIT);
  const immediatePrev = recent.length > 0 ? (recent[recent.length - 1] as string) : null;
  const lastSeen = new Map<string, number>();
  for (let i = 0; i < recent.length; i += 1) {
    lastSeen.set(recent[i] as string, i);
  }

  let bestSaturated: MathProblem | null = null;
  let bestRank = Number.POSITIVE_INFINITY;

  for (let attempt = 0; attempt < MAX_DEDUP_CANDIDATES; attempt += 1) {
    const candidate =
      req.realm === 'OVERWORLD'
        ? generateOverworldCandidate(req, ctx)
        : generateNethercoreCandidate(req, ctx);
    const seenIdx = lastSeen.get(candidate.dedupKey);
    if (seenIdx === undefined) return candidate;
    if (candidate.dedupKey !== immediatePrev && seenIdx < bestRank) {
      bestSaturated = candidate;
      bestRank = seenIdx;
    }
  }

  if (bestSaturated !== null) return bestSaturated;
  const fallbacks =
    req.realm === 'OVERWORLD'
      ? buildOverworldFallbacks(req, ctx)
      : buildNethercoreFallbacks(req, ctx);
  for (const fb of fallbacks) {
    if (fb.dedupKey !== immediatePrev) return fb;
  }
  return fallbacks[0] as MathProblem;
}
