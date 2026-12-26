import type { SeededRng } from '../rng.ts';
import type {
  DifficultyId,
  HeresyTier,
  InputMode,
  MathOp,
  MathProblem,
  NethercoreOp,
  ProblemDisplayBadge,
  ProblemRequest,
  ProblemTags,
} from '../types.ts';

export const PROBLEM_HISTORY_LIMIT = 24;
export const MAX_DEDUP_CANDIDATES = 20;

export const OVERWORLD_BASE_TIME_SEC = 15;
export const OVERWORLD_HERESY_TIME_SEC = 20;
export const FRACTURED_SCALES_BONUS_SEC = 10;
export const NETHERCORE_BASE_TIME_SEC = 25;
export const NETHERCORE_HERESY_TIME_SEC = 30;

export const DEEP_CONGRUENCE_MODULI = [12, 14, 15, 16, 18, 21, 24, 25, 26, 27, 28] as const;

const BINARY_INPUT_MAX_LEN = 16;
const DEFAULT_INPUT_MAX_LEN = 12;

export function appendProblemHistory(history: readonly string[], dedupKey: string): string[] {
  const next = [...history, dedupKey];
  return next.length > PROBLEM_HISTORY_LIMIT ? next.slice(next.length - PROBLEM_HISTORY_LIMIT) : next;
}

export function isRepdigit(n: number): boolean {
  if (!Number.isInteger(n) || n < 11) return false;
  const s = String(n);
  for (let i = 1; i < s.length; i += 1) {
    if (s[i] !== s[0]) return false;
  }
  return true;
}

export function isTrivialOverworldInt(n: number): boolean {
  return !Number.isInteger(n) || n <= 1 || n % 10 === 0 || isRepdigit(n);
}

export function buildValidInts(min: number, max: number): number[] {
  const out: number[] = [];
  for (let n = min; n <= max; n += 1) {
    if (!isTrivialOverworldInt(n)) out.push(n);
  }
  return out;
}

export const OW = {
  EASY_ADD: buildValidInts(3, 25),
  EASY_MUL: buildValidInts(3, 12),
  MED_ADD: buildValidInts(15, 79),
  MED_MUL_SQ: buildValidInts(4, 12),
  MED_MUL_BIG: buildValidInts(12, 24),
  MED_MUL_SM: buildValidInts(3, 8),
  MED_CHAIN_ADD: buildValidInts(12, 49),
  MED_CHAIN_C: buildValidInts(4, 29),
  HARD_MUL_A: buildValidInts(13, 29),
  HARD_MUL_B: buildValidInts(4, 9),
  HARD_CHAIN_C: buildValidInts(11, 49),
  HARD_DIV_D: buildValidInts(4, 15),
  HARD_MOD_M: buildValidInts(6, 13),
  HARD_TWO_A: buildValidInts(6, 19),
  HARD_TWO_C: buildValidInts(4, 15),
  NM_TWO_A: buildValidInts(8, 24),
  NM_TWO_C: buildValidInts(6, 19),
  NM_3D_DIV_D: buildValidInts(4, 19),
  NM_3D_DIV_Q: buildValidInts(6, 99),
  NM_3D_MUL_A: buildValidInts(101, 399),
  NM_3D_MUL_B: buildValidInts(3, 9),
  NM_3D_MUL_B_HERESY: buildValidInts(11, 15),
  NM_3D_C: buildValidInts(11, 89),
  NM_3D_B_DIV: buildValidInts(101, 499),
  NM_3D_A_TWO: buildValidInts(101, 299),
  NM_3D_B_TWO: buildValidInts(101, 399),
  NM_3D_MUL_B_TWO: buildValidInts(3, 8),
  NM_TAIL_K: buildValidInts(12, 79),
  NC_MOD_LOW: buildValidInts(3, 9),
  NC_MOD_HIGH: buildValidInts(4, 13),
} as const;

export interface GenCtx {
  readonly difficulty: DifficultyId;
  readonly heresyTier: HeresyTier;
  readonly isUltimate: boolean;
  readonly isRunicVeil: boolean;
}

export interface OwDraft {
  readonly op: MathOp;
  readonly prompt: string;
  readonly expectedValue: number;
  readonly expectedRaw?: string;
  readonly inputMode?: InputMode;
  readonly dedupKey: string;
  readonly operands: readonly number[];
  readonly intermediateSteps: readonly number[];
  readonly termCount: number;
  readonly tags?: Partial<ProblemTags>;
}

export interface NcDraft {
  readonly op: NethercoreOp;
  readonly prompt: string;
  readonly badge: Exclude<ProblemDisplayBadge, null>;
  readonly bitWidth: 4 | 8 | null;
  readonly inputMode: InputMode;
  readonly expectedValue: number;
  readonly dedupKey: string;
  readonly operands: readonly number[];
  readonly intermediateSteps: readonly number[];
  readonly termCount: number;
  readonly tags?: Partial<ProblemTags>;
}

export function formatHundredths(h: number): string {
  const whole = Math.floor(h / 100);
  const frac = h % 100;
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, '0').replace(/0+$/, '')}`;
}

export function formatBinary(val: number, bits: 4 | 8, hideSpace: boolean): string {
  const padded = (val >>> 0).toString(2).padStart(bits, '0');
  return bits === 8 && !hideSpace ? `${padded.slice(0, 4)} ${padded.slice(4)}` : padded;
}

export function formatHex(val: number, minDigits: 1 | 2): string {
  return `0x${(val >>> 0).toString(16).toUpperCase().padStart(minDigits, '0')}`;
}

export function sortedNums(nums: readonly number[]): string {
  return [...nums].sort((a, b) => a - b).join(',');
}

export function pickSubtrahend(rng: SeededRng, pool: readonly number[], upperExcl: number): number | null {
  const valid = pool.filter((v) => v < upperExcl);
  return valid.length > 0 ? rng.pick(valid) : null;
}

export function makeTags(ctx: GenCtx, p?: Partial<ProblemTags>): ProblemTags {
  return {
    isChained: p?.isChained ?? false,
    isDecimal: p?.isDecimal ?? false,
    isCipher: p?.isCipher ?? false,
    isMod: p?.isMod ?? false,
    isHeresy: ctx.heresyTier !== 'NONE',
    isArchHeresy: ctx.heresyTier === 'ARCH_HERESY',
    isRunicVeil: ctx.isRunicVeil,
    isUltimateChargeHeresy: ctx.isUltimate,
  };
}

export function makeOw(ctx: GenCtx, d: OwDraft): MathProblem {
  const baseTime = ctx.heresyTier !== 'NONE' ? OVERWORLD_HERESY_TIME_SEC : OVERWORLD_BASE_TIME_SEC;
  return {
    realm: 'OVERWORLD',
    difficulty: ctx.difficulty,
    op: d.op,
    prompt: d.prompt,
    displayBadge: null,
    bitWidth: null,
    inputMode: d.inputMode ?? 'INTEGER',
    maxInputLength: DEFAULT_INPUT_MAX_LEN,
    expectedRaw: d.expectedRaw ?? String(d.expectedValue),
    expectedValue: d.expectedValue,
    timeLimitSec: d.tags?.isDecimal === true ? baseTime + FRACTURED_SCALES_BONUS_SEC : baseTime,
    heresyTier: ctx.heresyTier,
    dedupKey: d.dedupKey,
    operands: d.operands,
    intermediateSteps: d.intermediateSteps,
    termCount: d.termCount,
    tags: makeTags({ ...ctx, isRunicVeil: false }, d.tags),
  };
}

export function makeNc(ctx: GenCtx, d: NcDraft): MathProblem {
  const u = d.expectedValue >>> 0;
  const expectedRaw =
    d.inputMode === 'BINARY' ? u.toString(2) : d.inputMode === 'HEX' ? u.toString(16).toUpperCase() : String(u);
  return {
    realm: 'NETHERCORE',
    difficulty: ctx.difficulty,
    op: d.op,
    prompt: d.prompt,
    displayBadge: ctx.isRunicVeil ? null : d.badge,
    bitWidth: d.bitWidth,
    inputMode: d.inputMode,
    maxInputLength: d.inputMode === 'BINARY' ? BINARY_INPUT_MAX_LEN : DEFAULT_INPUT_MAX_LEN,
    expectedRaw,
    expectedValue: u,
    timeLimitSec: ctx.heresyTier !== 'NONE' ? NETHERCORE_HERESY_TIME_SEC : NETHERCORE_BASE_TIME_SEC,
    heresyTier: ctx.heresyTier,
    dedupKey: d.dedupKey,
    operands: d.operands,
    intermediateSteps: d.intermediateSteps,
    termCount: d.termCount,
    tags: makeTags(ctx, d.tags),
  };
}

export function rollHeresy(req: ProblemRequest): { tier: HeresyTier; isUltimate: boolean } {
  let isHeresy = false;
  let isUltimate = false;
  if (req.forceUltimateHeresy === true) {
    isHeresy = true;
    isUltimate = true;
  } else if (req.previousTurnWasHeresy !== true) {
    const base = req.difficulty === 'EASY' ? 0.08 : 0.12;
    isHeresy = req.rng.chance(Math.min(1, base + (req.extraHeresyChance ?? 0)));
  }
  if (!isHeresy) return { tier: 'NONE', isUltimate: false };
  const archChance = req.archHeresyChance ?? 0;
  return {
    tier: archChance > 0 && req.rng.chance(archChance) ? 'ARCH_HERESY' : 'HERESY',
    isUltimate,
  };
}
