import type { SeededRng } from '../rng.ts';
import type { DifficultyId, EdictId, MathOp, MathProblem, ProblemRequest } from '../types.ts';
import {
  OW,
  buildValidInts,
  formatHundredths,
  isTrivialOverworldInt,
  makeOw,
  pickSubtrahend,
  sortedNums,
  type GenCtx,
} from './math_shared.ts';

type OverworldTwist = 'STANDARD' | 'CIPHER' | 'DECIMAL' | 'CHAINS';

interface DivTriple {
  readonly dividend: number;
  readonly divisor: number;
  readonly quotient: number;
}

function buildDivTriples(
  divisors: readonly number[],
  quotients: readonly number[],
  minDividend: number,
  maxDividend: number,
): readonly DivTriple[] {
  const out: DivTriple[] = [];
  for (const divisor of divisors) {
    for (const quotient of quotients) {
      const dividend = divisor * quotient;
      if (dividend >= minDividend && dividend <= maxDividend && dividend !== divisor && !isTrivialOverworldInt(dividend)) {
        out.push({ dividend, divisor, quotient });
      }
    }
  }
  return out;
}

const MED_DIV_TRIPLES = buildDivTriples(buildValidInts(3, 13), buildValidInts(3, 19), 12, 156);
const HARD_DIV_TRIPLES = buildDivTriples(OW.HARD_DIV_D, buildValidInts(5, 39), 24, 240);
const NM_3D_DIV_TRIPLES = buildDivTriples(OW.NM_3D_DIV_D, OW.NM_3D_DIV_Q, 101, 998);
const NM_3D_DIV_MUL_TRIPLES = NM_3D_DIV_TRIPLES.filter((t) => t.quotient <= 60);

function rollOverworldTwist(rng: SeededRng, edicts: readonly EdictId[]): OverworldTwist {
  const hasCipher = edicts.includes('ciphered_ledger');
  const hasDec = edicts.includes('fractured_scales');
  const hasChains = edicts.includes('trial_of_chains');
  if (hasCipher && hasDec && hasChains) {
    const r = rng.next();
    return r < 0.2 ? 'CIPHER' : r < 0.6 ? 'DECIMAL' : 'CHAINS';
  }
  if (hasCipher && hasDec) return rng.chance(0.2) ? 'CIPHER' : 'DECIMAL';
  if (hasCipher && hasChains) return rng.chance(0.2) ? 'CIPHER' : 'CHAINS';
  if (hasDec && hasChains) return rng.chance(0.4) ? 'DECIMAL' : 'CHAINS';
  if (hasCipher) return rng.chance(0.2) ? 'CIPHER' : 'STANDARD';
  if (hasDec) return 'DECIMAL';
  if (hasChains) return 'CHAINS';
  return 'STANDARD';
}

function appendTailTerms(
  rng: SeededRng,
  accIn: number,
  operands: number[],
  steps: number[],
  parts: string[],
  pool: readonly number[],
  extraCount: number,
): number {
  let acc = accIn;
  for (let i = 0; i < extraCount; i += 1) {
    const sub = rng.chance(0.5) ? pickSubtrahend(rng, pool, acc) : null;
    if (sub !== null) {
      acc -= sub;
      operands.push(sub);
      steps.push(acc);
      parts.push(`- ${sub}`);
    } else {
      const addVal = rng.pick(pool);
      acc += addVal;
      operands.push(addVal);
      steps.push(acc);
      parts.push(`+ ${addVal}`);
    }
  }
  return acc;
}

function cipherBasePool(d: DifficultyId): readonly number[] {
  return d === 'EASY' ? OW.EASY_ADD : d === 'MEDIUM' ? OW.MED_CHAIN_ADD : OW.MED_ADD;
}

function cipherMulPool(d: DifficultyId): readonly number[] {
  return d === 'EASY' ? OW.EASY_MUL : d === 'MEDIUM' ? OW.MED_MUL_SQ : OW.HARD_DIV_D;
}

function genOwCipher(rng: SeededRng, ctx: GenCtx): MathProblem {
  const basePool = cipherBasePool(ctx.difficulty);
  const mulPool = cipherMulPool(ctx.difficulty);
  const forms = ctx.difficulty === 'EASY' ? (['ADD', 'SUB', 'MUL'] as const) : (['ADD', 'SUB', 'MUL', 'DIV'] as const);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const form = rng.pick(forms);
    if (form === 'ADD') {
      const a = rng.pick(basePool);
      const ans = rng.pick(basePool);
      const c = a + ans;
      if (!isTrivialOverworldInt(c)) return makeOw(ctx, { op: 'CIPHER_ALGEBRA', prompt: `${a} + ? = ${c}`, expectedValue: ans, dedupKey: `OW:CIPHER:ADD:${a},${c}`, operands: [a, c], intermediateSteps: [ans], termCount: 2, tags: { isCipher: true } });
    } else if (form === 'SUB') {
      const c = rng.pick(basePool);
      const ans = rng.pick(basePool);
      const a = c + ans;
      if (!isTrivialOverworldInt(a)) return makeOw(ctx, { op: 'CIPHER_ALGEBRA', prompt: `${a} - ? = ${c}`, expectedValue: ans, dedupKey: `OW:CIPHER:SUB:${a},${c}`, operands: [a, c], intermediateSteps: [ans], termCount: 2, tags: { isCipher: true } });
    } else if (form === 'MUL') {
      const a = rng.pick(mulPool);
      const validAns = mulPool.filter((v) => !isTrivialOverworldInt(a * v));
      if (validAns.length > 0) {
        const ans = rng.pick(validAns);
        const c = a * ans;
        return makeOw(ctx, { op: 'CIPHER_ALGEBRA', prompt: `${a} × ? = ${c}`, expectedValue: ans, dedupKey: `OW:CIPHER:MUL:${a},${c}`, operands: [a, c], intermediateSteps: [ans], termCount: 2, tags: { isCipher: true } });
      }
    } else {
      const b = rng.pick(mulPool);
      const validC = mulPool.filter((v) => !isTrivialOverworldInt(b * v));
      if (validC.length > 0) {
        const c = rng.pick(validC);
        const ans = b * c;
        return makeOw(ctx, { op: 'CIPHER_ALGEBRA', prompt: `? ÷ ${b} = ${c}`, expectedValue: ans, dedupKey: `OW:CIPHER:DIV:${b},${c}`, operands: [b, c], intermediateSteps: [ans], termCount: 2, tags: { isCipher: true } });
      }
    }
  }
  return makeOw(ctx, { op: 'CIPHER_ALGEBRA', prompt: '4 + ? = 13', expectedValue: 9, dedupKey: 'OW:CIPHER:ADD:4,13', operands: [4, 13], intermediateSteps: [9], termCount: 2, tags: { isCipher: true } });
}

function genOwDecimal(rng: SeededRng, ctx: GenCtx): MathProblem {
  const baseTerms =
    ctx.difficulty === 'EASY' ? 2 : ctx.difficulty === 'MEDIUM' ? (rng.chance(0.5) ? 2 : 3) : ctx.difficulty === 'HARD' ? 3 : rng.chance(0.5) ? 3 : 4;
  const terms = Math.min(4, baseTerms + (ctx.heresyTier !== 'NONE' ? 1 : 0));
  const operands: number[] = [];
  const steps: number[] = [];
  const parts: string[] = [];
  let accH = 0;

  if (rng.chance(0.5)) {
    const d = rng.pick(ctx.difficulty === 'EASY' ? ([2, 5] as const) : ([2, 4, 5] as const));
    const maxN = ctx.difficulty === 'EASY' ? 19 : ctx.difficulty === 'MEDIUM' ? 23 : 29;
    const validN: number[] = [];
    for (let n = 3; n <= maxN; n += 1) {
      if (!isTrivialOverworldInt(n) && n % d !== 0 && n !== d) validN.push(n);
    }
    const n = rng.pick(validN);
    // d is strictly in {2, 4, 5}, so 100 / d is an exact integer (50, 25, 20)
    accH = n * (100 / d);
    operands.push(n, d);
    steps.push(accH / 100);
    parts.push(`${n} ÷ ${d}`);
  } else {
    const fracs = ctx.difficulty === 'EASY' ? ([20, 40, 50, 60, 80] as const) : ([20, 25, 40, 50, 60, 75, 80] as const);
    const maxW = ctx.difficulty === 'EASY' ? 8 : ctx.difficulty === 'MEDIUM' ? 12 : 16;
    const aH = rng.nextInt(2, maxW) * 100 + rng.pick(fracs);
    if (ctx.difficulty === 'HARD' || ctx.difficulty === 'NIGHTMARE') {
      const k = rng.pick(OW.HARD_MUL_B);
      accH = aH * k;
      operands.push(aH / 100, k);
      steps.push(accH / 100);
      parts.push(`${formatHundredths(aH)} × ${k}`);
    } else {
      const bH = rng.nextInt(1, maxW - 1) * 100 + rng.pick(fracs);
      const useSub = aH > bH + 50 && rng.chance(0.45);
      accH = useSub ? aH - bH : aH + bH;
      operands.push(aH / 100, bH / 100);
      steps.push(accH / 100);
      parts.push(`${formatHundredths(aH)} ${useSub ? '-' : '+'} ${formatHundredths(bH)}`);
    }
  }

  const tailFracs = [0, 20, 50, 80] as const;
  for (let i = 2; i < terms; i += 1) {
    const stepH = rng.nextInt(2, ctx.difficulty === 'EASY' ? 6 : 12) * 100 + rng.pick(tailFracs);
    const whole = Math.floor(stepH / 100);
    const safeH = stepH % 100 === 0 && isTrivialOverworldInt(whole) ? stepH + 50 : stepH;
    if (accH > safeH + 25 && rng.chance(0.45)) {
      accH -= safeH;
      operands.push(safeH / 100);
      steps.push(accH / 100);
      parts.push(`- ${formatHundredths(safeH)}`);
    } else {
      accH += safeH;
      operands.push(safeH / 100);
      steps.push(accH / 100);
      parts.push(`+ ${formatHundredths(safeH)}`);
    }
  }

  const prompt = parts.join(' ');
  return makeOw(ctx, {
    op: 'DECIMAL_ARITH',
    prompt,
    expectedValue: accH / 100,
    expectedRaw: formatHundredths(accH),
    inputMode: 'DECIMAL',
    dedupKey: `OW:DEC:${prompt}`,
    operands,
    intermediateSteps: steps,
    termCount: terms,
    tags: { isDecimal: true, isChained: terms >= 3 },
  });
}

function genOwEasy(rng: SeededRng, ctx: GenCtx, chainBonus: number): MathProblem {
  if (chainBonus > 0) {
    const terms = Math.min(4, 2 + chainBonus);
    const useMul = rng.chance(0.35);
    const operands: number[] = [];
    const steps: number[] = [];
    const parts: string[] = [];
    let acc = 0;
    if (useMul) {
      const a = rng.pick(OW.EASY_MUL);
      const b = rng.pick(OW.EASY_MUL);
      acc = a * b;
      operands.push(a, b);
      steps.push(acc);
      parts.push(`${a} × ${b}`);
    } else {
      const a = rng.pick(OW.EASY_ADD);
      const b = rng.pick(OW.EASY_ADD);
      acc = a + b;
      operands.push(a, b);
      steps.push(acc);
      parts.push(`${a} + ${b}`);
    }
    acc = appendTailTerms(rng, acc, operands, steps, parts, OW.EASY_ADD, terms - 2);
    const prompt = parts.join(' ');
    const op: MathOp = useMul ? 'CHAIN_MIXED' : prompt.includes(' - ') ? 'HARD_CHAIN_SUB' : 'HARD_CHAIN_ADD';
    const dedupKey = op === 'HARD_CHAIN_ADD' ? `OW:HARD_CHAIN_ADD:${sortedNums(operands)}` : `OW:${op}:${prompt}`;
    return makeOw(ctx, { op, prompt, expectedValue: acc, dedupKey, operands, intermediateSteps: steps, termCount: terms, tags: { isChained: true } });
  }

  const op = rng.pick(['ADD', 'SUB', 'MUL'] as const);
  if (op === 'MUL') {
    const a = rng.pick(OW.EASY_MUL);
    const b = rng.pick(OW.EASY_MUL);
    return makeOw(ctx, { op: 'MUL', prompt: `${a} × ${b}`, expectedValue: a * b, dedupKey: `OW:MUL:${sortedNums([a, b])}`, operands: [a, b], intermediateSteps: [a * b], termCount: 2 });
  }
  if (op === 'SUB') {
    const a = rng.pick(OW.EASY_ADD.filter((v) => v >= 5));
    const b = pickSubtrahend(rng, OW.EASY_ADD, a) ?? 3;
    return makeOw(ctx, { op: 'SUB', prompt: `${a} - ${b}`, expectedValue: a - b, dedupKey: `OW:SUB:${a},${b}`, operands: [a, b], intermediateSteps: [a - b], termCount: 2 });
  }
  const a = rng.pick(OW.EASY_ADD);
  const b = rng.pick(OW.EASY_ADD);
  return makeOw(ctx, { op: 'ADD', prompt: `${a} + ${b}`, expectedValue: a + b, dedupKey: `OW:ADD:${sortedNums([a, b])}`, operands: [a, b], intermediateSteps: [a + b], termCount: 2 });
}

function genOwMedium(rng: SeededRng, ctx: GenCtx, chainBonus: number): MathProblem {
  if (chainBonus > 0 || rng.chance(0.45)) {
    const tailCount = chainBonus >= 2 ? 2 : 1;
    const variant = rng.pick(['MUL_CHAIN', 'ADD_SUB_CHAIN', 'DIV_CHAIN'] as const);
    const operands: number[] = [];
    const steps: number[] = [];
    const parts: string[] = [];
    let acc = 0;

    if (variant === 'MUL_CHAIN') {
      const a = rng.pick(OW.MED_MUL_SQ);
      const b = rng.pick(OW.MED_MUL_SQ);
      acc = a * b;
      operands.push(a, b);
      steps.push(acc);
      parts.push(`${a} × ${b}`);
    } else if (variant === 'DIV_CHAIN') {
      const t = rng.pick(MED_DIV_TRIPLES);
      acc = t.quotient;
      operands.push(t.dividend, t.divisor);
      steps.push(acc);
      parts.push(`${t.dividend} ÷ ${t.divisor}`);
    } else {
      const a = rng.pick(OW.MED_CHAIN_ADD);
      const b = rng.pick(OW.MED_CHAIN_ADD);
      acc = a + b;
      operands.push(a, b);
      steps.push(acc);
      parts.push(`${a} + ${b}`);
    }

    if (variant === 'ADD_SUB_CHAIN') {
      const c = pickSubtrahend(rng, OW.MED_CHAIN_ADD, acc) ?? rng.pick(OW.MED_CHAIN_C);
      acc -= c;
      operands.push(c);
      steps.push(acc);
      parts.push(`- ${c}`);
      if (tailCount > 1) acc = appendTailTerms(rng, acc, operands, steps, parts, OW.MED_CHAIN_C, tailCount - 1);
    } else {
      acc = appendTailTerms(rng, acc, operands, steps, parts, OW.MED_CHAIN_C, tailCount);
    }

    const prompt = parts.join(' ');
    const op: MathOp = variant === 'ADD_SUB_CHAIN' ? 'HARD_CHAIN_SUB' : 'CHAIN_MIXED';
    return makeOw(ctx, { op, prompt, expectedValue: acc, dedupKey: `OW:${op}:${prompt}`, operands, intermediateSteps: steps, termCount: 2 + tailCount, tags: { isChained: true } });
  }

  const op = rng.pick(['ADD', 'SUB', 'MUL', 'DIV'] as const);
  if (op === 'DIV') {
    const t = rng.pick(MED_DIV_TRIPLES);
    return makeOw(ctx, { op: 'DIV', prompt: `${t.dividend} ÷ ${t.divisor}`, expectedValue: t.quotient, dedupKey: `OW:DIV:${t.dividend},${t.divisor}`, operands: [t.dividend, t.divisor], intermediateSteps: [t.quotient], termCount: 2 });
  }
  if (op === 'MUL') {
    const bigMode = rng.chance(0.5);
    const a = bigMode ? rng.pick(OW.MED_MUL_BIG) : rng.pick(OW.MED_MUL_SQ);
    const b = bigMode ? rng.pick(OW.MED_MUL_SM) : rng.pick(OW.MED_MUL_SQ);
    return makeOw(ctx, { op: 'MUL', prompt: `${a} × ${b}`, expectedValue: a * b, dedupKey: `OW:MUL:${sortedNums([a, b])}`, operands: [a, b], intermediateSteps: [a * b], termCount: 2 });
  }
  if (op === 'SUB') {
    const a = rng.pick(OW.MED_ADD.filter((v) => v >= 28));
    const b = pickSubtrahend(rng, OW.MED_ADD, a) ?? 15;
    return makeOw(ctx, { op: 'SUB', prompt: `${a} - ${b}`, expectedValue: a - b, dedupKey: `OW:SUB:${a},${b}`, operands: [a, b], intermediateSteps: [a - b], termCount: 2 });
  }
  const a = rng.pick(OW.MED_ADD);
  const b = rng.pick(OW.MED_ADD);
  return makeOw(ctx, { op: 'ADD', prompt: `${a} + ${b}`, expectedValue: a + b, dedupKey: `OW:ADD:${sortedNums([a, b])}`, operands: [a, b], intermediateSteps: [a + b], termCount: 2 });
}

function genOwHardMod(rng: SeededRng, ctx: GenCtx, chained: boolean): MathProblem {
  const m = rng.pick(OW.HARD_MOD_M);
  const validX: number[] = [];
  for (let x = 35; x <= 149; x += 1) {
    if (!isTrivialOverworldInt(x) && x % m !== 0) validX.push(x);
  }
  const x = rng.pick(validX);
  const rem = x % m;
  if (!chained) {
    return makeOw(ctx, { op: 'MOD', prompt: `${x} % ${m}`, expectedValue: rem, dedupKey: `OW:MOD:${x},${m}`, operands: [x, m], intermediateSteps: [rem], termCount: 2, tags: { isMod: true } });
  }
  const c = rng.pick(OW.HARD_CHAIN_C);
  const ans = rem + c;
  const prompt = `${x} % ${m} + ${c}`;
  return makeOw(ctx, { op: 'MOD', prompt, expectedValue: ans, dedupKey: `OW:MOD:${prompt}`, operands: [x, m, c], intermediateSteps: [rem, ans], termCount: 3, tags: { isMod: true, isChained: true } });
}

function genOwTwoProduct(
  rng: SeededRng,
  ctx: GenCtx,
  poolA: readonly number[],
  poolC: readonly number[],
  extraTail: number,
  op: MathOp,
): MathProblem {
  let a = rng.pick(poolA);
  let b = rng.pick(OW.HARD_MUL_B);
  let c = rng.pick(poolC);
  let d = rng.pick(OW.NM_3D_MUL_B_TWO);
  let p1 = a * b;
  let p2 = c * d;
  const useSub = p1 !== p2 && rng.chance(0.5);
  if (useSub && p1 < p2) {
    [a, b, c, d, p1, p2] = [c, d, a, b, p2, p1];
  }
  let acc = useSub ? p1 - p2 : p1 + p2;
  const operands: number[] = [a, b, c, d];
  const steps: number[] = [p1, p2, acc];
  const parts: string[] = [`${a} × ${b}`, `${useSub ? '-' : '+'} ${c} × ${d}`];
  if (extraTail > 0) acc = appendTailTerms(rng, acc, operands, steps, parts, OW.HARD_CHAIN_C, extraTail);
  const prompt = parts.join(' ');
  return makeOw(ctx, { op, prompt, expectedValue: acc, dedupKey: `OW:${op}:${prompt}`, operands, intermediateSteps: steps, termCount: 4 + extraTail, tags: { isChained: true } });
}

function genOwHardMulChain(rng: SeededRng, ctx: GenCtx, totalTerms: number, op: MathOp): MathProblem {
  const a = rng.pick(OW.HARD_MUL_A);
  const b = rng.pick(OW.HARD_MUL_B);
  const prod = a * b;
  const c = rng.pick(OW.HARD_CHAIN_C);
  const operands: number[] = [];
  const steps: number[] = [];
  const parts: string[] = [];
  let acc = 0;

  if (totalTerms === 3 && rng.chance(0.28)) {
    acc = c + prod;
    operands.push(c, a, b);
    steps.push(prod, acc);
    parts.push(`${c} + ${a} × ${b}`);
  } else if (rng.chance(0.5)) {
    acc = prod - c;
    operands.push(a, b, c);
    steps.push(prod, acc);
    parts.push(`${a} × ${b} - ${c}`);
  } else {
    acc = prod + c;
    operands.push(a, b, c);
    steps.push(prod, acc);
    parts.push(`${a} × ${b} + ${c}`);
  }

  if (totalTerms > 3) acc = appendTailTerms(rng, acc, operands, steps, parts, OW.HARD_CHAIN_C, totalTerms - 3);
  const prompt = parts.join(' ');
  return makeOw(ctx, { op, prompt, expectedValue: acc, dedupKey: `OW:${op}:${prompt}`, operands, intermediateSteps: steps, termCount: totalTerms, tags: { isChained: true } });
}

function genOwHardDivChain(rng: SeededRng, ctx: GenCtx, totalTerms: number): MathProblem {
  const t = rng.pick(HARD_DIV_TRIPLES);
  const operands: number[] = [];
  const steps: number[] = [];
  const parts: string[] = [];
  let acc = t.quotient;

  if (totalTerms === 3 && rng.chance(0.28)) {
    const c = rng.pick(OW.HARD_CHAIN_C);
    acc = c + t.quotient;
    operands.push(c, t.dividend, t.divisor);
    steps.push(t.quotient, acc);
    parts.push(`${c} + ${t.dividend} ÷ ${t.divisor}`);
  } else {
    operands.push(t.dividend, t.divisor);
    steps.push(t.quotient);
    parts.push(`${t.dividend} ÷ ${t.divisor}`);
    acc = appendTailTerms(rng, acc, operands, steps, parts, OW.MED_CHAIN_C, totalTerms - 2);
  }

  const prompt = parts.join(' ');
  const op: MathOp = totalTerms >= 4 ? 'NIGHTMARE_CHAIN' : 'CHAIN_MIXED';
  return makeOw(ctx, { op, prompt, expectedValue: acc, dedupKey: `OW:${op}:${prompt}`, operands, intermediateSteps: steps, termCount: totalTerms, tags: { isChained: true } });
}

function genOwHard(rng: SeededRng, ctx: GenCtx, hasChains: boolean): MathProblem {
  const isHeresy = ctx.heresyTier !== 'NONE';
  if (isHeresy && rng.chance(0.42)) {
    return genOwTwoProduct(rng, ctx, OW.HARD_TWO_A, OW.HARD_TWO_C, hasChains ? 1 : 0, 'CHAIN_MIXED');
  }
  const extra = (hasChains ? 1 : 0) + (isHeresy ? 1 : 0);
  const r = rng.next();
  if (r < 0.16) return genOwHardMod(rng, ctx, hasChains || isHeresy || rng.chance(0.55));
  if (r < 0.43) return genOwHardDivChain(rng, ctx, Math.min(5, 3 + extra));
  if (r < 0.65) return genOwHardMulChain(rng, ctx, Math.min(5, 4 + (hasChains ? 1 : 0)), 'CHAIN_MIXED');
  return genOwHardMulChain(rng, ctx, Math.min(5, 3 + extra), 'CHAIN_MIXED');
}

function genOwNightmare3Digit(rng: SeededRng, ctx: GenCtx, hasChains: boolean): MathProblem {
  const isHeresy = ctx.heresyTier !== 'NONE';
  const escalateB = isHeresy && rng.chance(0.5);
  const extraTail = (hasChains ? 1 : 0) + (isHeresy && !escalateB ? 1 : 0);
  const operands: number[] = [];
  const steps: number[] = [];
  const parts: string[] = [];
  let acc = 0;

  const roll = rng.next();
  if (roll < 0.28) {
    if (rng.chance(0.5)) {
      const t = rng.pick(NM_3D_DIV_TRIPLES);
      const bVal = rng.pick(OW.NM_3D_B_DIV);
      if (bVal > t.quotient && rng.chance(0.5)) {
        acc = bVal - t.quotient;
        operands.push(bVal, t.dividend, t.divisor);
        steps.push(t.quotient, acc);
        parts.push(`${bVal} - ${t.dividend} ÷ ${t.divisor}`);
      } else {
        acc = t.quotient + bVal;
        operands.push(t.dividend, t.divisor, bVal);
        steps.push(t.quotient, acc);
        parts.push(`${t.dividend} ÷ ${t.divisor} + ${bVal}`);
      }
    } else {
      const a = rng.pick(OW.NM_3D_A_TWO);
      const b = rng.pick(escalateB ? OW.NM_3D_MUL_B_HERESY : OW.NM_3D_MUL_B_TWO);
      const bVal = rng.pick(OW.NM_3D_B_TWO);
      const prod = a * b;
      if (prod > bVal && rng.chance(0.55)) {
        acc = prod - bVal;
        operands.push(a, b, bVal);
        steps.push(prod, acc);
        parts.push(`${a} × ${b} - ${bVal}`);
      } else if (rng.chance(0.35)) {
        acc = bVal + prod;
        operands.push(bVal, a, b);
        steps.push(prod, acc);
        parts.push(`${bVal} + ${a} × ${b}`);
      } else {
        acc = prod + bVal;
        operands.push(a, b, bVal);
        steps.push(prod, acc);
        parts.push(`${a} × ${b} + ${bVal}`);
      }
    }
  } else if (roll < 0.64) {
    const form = rng.pick(['DIV_ADD_SUB', 'C_PLUS_DIV', 'DIV_MUL'] as const);
    if (form === 'DIV_MUL') {
      const t = rng.pick(NM_3D_DIV_MUL_TRIPLES);
      const b = rng.pick(escalateB ? OW.NM_3D_MUL_B_HERESY : OW.NM_3D_MUL_B);
      acc = t.quotient * b;
      operands.push(t.dividend, t.divisor, b);
      steps.push(t.quotient, acc);
      parts.push(`${t.dividend} ÷ ${t.divisor} × ${b}`);
    } else if (form === 'C_PLUS_DIV') {
      const t = rng.pick(NM_3D_DIV_TRIPLES);
      const c = rng.pick(OW.NM_3D_C);
      acc = c + t.quotient;
      operands.push(c, t.dividend, t.divisor);
      steps.push(t.quotient, acc);
      parts.push(`${c} + ${t.dividend} ÷ ${t.divisor}`);
    } else {
      const t = rng.pick(NM_3D_DIV_TRIPLES);
      const subC = rng.chance(0.45) ? pickSubtrahend(rng, OW.NM_3D_C, t.quotient) : null;
      if (subC !== null) {
        acc = t.quotient - subC;
        operands.push(t.dividend, t.divisor, subC);
        steps.push(t.quotient, acc);
        parts.push(`${t.dividend} ÷ ${t.divisor} - ${subC}`);
      } else {
        const c = rng.pick(OW.NM_3D_C);
        acc = t.quotient + c;
        operands.push(t.dividend, t.divisor, c);
        steps.push(t.quotient, acc);
        parts.push(`${t.dividend} ÷ ${t.divisor} + ${c}`);
      }
    }
  } else {
    const a = rng.pick(OW.NM_3D_MUL_A);
    const b = rng.pick(escalateB ? OW.NM_3D_MUL_B_HERESY : OW.NM_3D_MUL_B);
    const c = rng.pick(OW.NM_3D_C);
    const prod = a * b;
    const form = rng.pick(['MUL_ADD', 'MUL_SUB', 'C_PLUS_MUL'] as const);
    if (form === 'MUL_SUB') {
      acc = prod - c;
      operands.push(a, b, c);
      steps.push(prod, acc);
      parts.push(`${a} × ${b} - ${c}`);
    } else if (form === 'C_PLUS_MUL') {
      acc = c + prod;
      operands.push(c, a, b);
      steps.push(prod, acc);
      parts.push(`${c} + ${a} × ${b}`);
    } else {
      acc = prod + c;
      operands.push(a, b, c);
      steps.push(prod, acc);
      parts.push(`${a} × ${b} + ${c}`);
    }
  }

  if (extraTail > 0) acc = appendTailTerms(rng, acc, operands, steps, parts, OW.NM_TAIL_K, extraTail);
  const prompt = parts.join(' ');
  return makeOw(ctx, { op: 'NIGHTMARE_CHAIN', prompt, expectedValue: acc, dedupKey: `OW:NM3D:${prompt}`, operands, intermediateSteps: steps, termCount: 3 + extraTail, tags: { isChained: true } });
}

function genOwNightmare(rng: SeededRng, ctx: GenCtx, hasChains: boolean): MathProblem {
  if (rng.chance(0.65)) return genOwNightmare3Digit(rng, ctx, hasChains);
  const isHeresy = ctx.heresyTier !== 'NONE';
  const extra = (hasChains ? 1 : 0) + (isHeresy ? 1 : 0);
  const roll = rng.next();
  if (roll < 0.25) return genOwHardMod(rng, ctx, hasChains || isHeresy || rng.chance(0.65));
  if (roll < 0.62) return genOwTwoProduct(rng, ctx, OW.NM_TWO_A, OW.NM_TWO_C, extra > 0 ? 1 : 0, 'NIGHTMARE_CHAIN');
  return genOwHardMulChain(rng, ctx, Math.min(5, 4 + (extra > 0 ? 1 : 0)), 'NIGHTMARE_CHAIN');
}

export function generateOverworldCandidate(req: ProblemRequest, ctx: GenCtx): MathProblem {
  const { rng, difficulty } = req;
  const twist = rollOverworldTwist(rng, req.edictIds ?? []);
  if (twist === 'CIPHER') return genOwCipher(rng, ctx);
  if (twist === 'DECIMAL') return genOwDecimal(rng, ctx);

  const hasChains = twist === 'CHAINS';
  const chainBonus = (hasChains ? 1 : 0) + (ctx.heresyTier !== 'NONE' ? 1 : 0);

  if (difficulty === 'EASY') return genOwEasy(rng, ctx, chainBonus);
  if (difficulty === 'MEDIUM') return genOwMedium(rng, ctx, chainBonus);
  if (difficulty === 'HARD') return genOwHard(rng, ctx, hasChains);
  return genOwNightmare(rng, ctx, hasChains);
}

export function buildOverworldFallbacks(req: ProblemRequest, ctx: GenCtx): MathProblem[] {
  const edicts = req.edictIds ?? [];
  if (edicts.includes('fractured_scales')) {
    return [
      makeOw(ctx, { op: 'DECIMAL_ARITH', prompt: '7 ÷ 2 + 3', expectedValue: 6.5, expectedRaw: '6.5', inputMode: 'DECIMAL', dedupKey: 'OW:DEC:7 ÷ 2 + 3', operands: [7, 2, 3], intermediateSteps: [3.5, 6.5], termCount: 3, tags: { isDecimal: true, isChained: true } }),
      makeOw(ctx, { op: 'DECIMAL_ARITH', prompt: '9 ÷ 4 + 2', expectedValue: 4.25, expectedRaw: '4.25', inputMode: 'DECIMAL', dedupKey: 'OW:DEC:9 ÷ 4 + 2', operands: [9, 4, 2], intermediateSteps: [2.25, 4.25], termCount: 3, tags: { isDecimal: true, isChained: true } }),
    ];
  }
  if (req.difficulty === 'NIGHTMARE') {
    return [
      makeOw(ctx, { op: 'NIGHTMARE_CHAIN', prompt: '124 ÷ 4 + 17', expectedValue: 48, dedupKey: 'OW:NM3D:124 ÷ 4 + 17', operands: [124, 4, 17], intermediateSteps: [31, 48], termCount: 3, tags: { isChained: true } }),
      makeOw(ctx, { op: 'NIGHTMARE_CHAIN', prompt: '132 × 3 - 45', expectedValue: 351, dedupKey: 'OW:NM3D:132 × 3 - 45', operands: [132, 3, 45], intermediateSteps: [396, 351], termCount: 3, tags: { isChained: true } }),
    ];
  }
  return [
    makeOw(ctx, { op: 'CHAIN_MIXED', prompt: '13 × 4 + 9', expectedValue: 61, dedupKey: 'OW:CHAIN_MIXED:13 × 4 + 9', operands: [13, 4, 9], intermediateSteps: [52, 61], termCount: 3, tags: { isChained: true } }),
    makeOw(ctx, { op: 'CHAIN_MIXED', prompt: '14 × 5 - 12', expectedValue: 58, dedupKey: 'OW:CHAIN_MIXED:14 × 5 - 12', operands: [14, 5, 12], intermediateSteps: [70, 58], termCount: 3, tags: { isChained: true } }),
  ];
}
