import type { SeededRng } from '../rng.ts';
import type { MathProblem, NethercoreOp, ProblemRequest } from '../types.ts';
import {
  DEEP_CONGRUENCE_MODULI,
  OW,
  formatBinary,
  formatHex,
  isTrivialOverworldInt,
  makeNc,
  sortedNums,
  type GenCtx,
} from './math_shared.ts';

const NC_4BIT = Array.from({ length: 13 }, (_, i) => i + 2);
const NC_8BIT = Array.from({ length: 0xfe - 0x12 + 1 }, (_, i) => i + 0x12);
const NC_HEX2 = Array.from({ length: 0xff - 0x10 + 1 }, (_, i) => i + 0x10);

function genNcMod(rng: SeededRng, ctx: GenCtx, deepCongruence: boolean): MathProblem {
  const modPool = deepCongruence
    ? DEEP_CONGRUENCE_MODULI
    : ctx.difficulty === 'HARD' || ctx.difficulty === 'NIGHTMARE'
      ? OW.NC_MOD_HIGH
      : OW.NC_MOD_LOW;
  const m = rng.pick(modPool);
  const validX: number[] = [];
  for (let x = m + 2; x <= Math.min(180, m * 5 + m - 1); x += 1) {
    if (!isTrivialOverworldInt(x) && x % m !== 0) validX.push(x);
  }
  const x = rng.pick(validX);
  const ans = x % m;
  return makeNc(ctx, {
    op: 'MOD',
    prompt: `${x} % ${m}`,
    badge: 'DEC',
    bitWidth: null,
    inputMode: 'INTEGER',
    expectedValue: ans,
    dedupKey: `NC:MOD:${x},${m}`,
    operands: [x, m],
    intermediateSteps: [ans],
    termCount: 2,
    tags: { isMod: true },
  });
}

function genNcCompound(rng: SeededRng, ctx: GenCtx, bits: 4 | 8): MathProblem {
  const mask = bits === 4 ? 0xf : 0xff;
  const pool = bits === 4 ? NC_4BIT : NC_8BIT;
  const a = rng.pick(pool);
  let b = rng.pick(pool);
  if (b === a) b = pool[(pool.indexOf(a) + 3) % pool.length] as number;
  let c = rng.pick(pool);
  if (c === b) c = pool[(pool.indexOf(b) + 5) % pool.length] as number;

  const ops = ['&', '|', '^'] as const;
  const op1 = rng.pick(ops);
  const op2 = rng.pick(ops.filter((o) => o !== op1));
  const step1 = (op1 === '&' ? a & b : op1 === '|' ? a | b : a ^ b) & mask;
  const ans = (op2 === '&' ? step1 & c : op2 === '|' ? step1 | c : step1 ^ c) & mask;
  const prompt = `(${formatBinary(a, bits, ctx.isRunicVeil)} ${op1} ${formatBinary(b, bits, ctx.isRunicVeil)}) ${op2} ${formatBinary(c, bits, ctx.isRunicVeil)}`;
  return makeNc(ctx, {
    op: 'COMPOUND_LOGIC',
    prompt,
    badge: bits === 4 ? '4-BIT' : '8-BIT',
    bitWidth: bits,
    inputMode: 'BINARY',
    expectedValue: ans,
    dedupKey: `NC:${bits}:COMPOUND:${op1}:${op2}:${a},${b},${c}`,
    operands: [a, b, c],
    intermediateSteps: [step1, ans],
    termCount: 3,
    tags: { isChained: true },
  });
}

function genNcBitBinaryOp(rng: SeededRng, ctx: GenCtx, op: 'BIT_AND' | 'BIT_OR' | 'BIT_XOR', bits: 4 | 8): MathProblem {
  const mask = bits === 4 ? 0xf : 0xff;
  const pool = bits === 4 ? NC_4BIT : NC_8BIT;
  const a = rng.pick(pool);
  let b = rng.pick(pool);
  if (b === a) b = pool[(pool.indexOf(a) + 1) % pool.length] as number;
  const sym = op === 'BIT_AND' ? '&' : op === 'BIT_OR' ? '|' : '^';
  const ans = (op === 'BIT_AND' ? a & b : op === 'BIT_OR' ? a | b : a ^ b) & mask;
  return makeNc(ctx, {
    op,
    prompt: `${formatBinary(a, bits, ctx.isRunicVeil)} ${sym} ${formatBinary(b, bits, ctx.isRunicVeil)}`,
    badge: bits === 4 ? '4-BIT' : '8-BIT',
    bitWidth: bits,
    inputMode: 'BINARY',
    expectedValue: ans,
    dedupKey: `NC:${bits}:${op}:${sortedNums([a, b])}`,
    operands: [a, b],
    intermediateSteps: [ans],
    termCount: 2,
  });
}

export function generateNethercoreCandidate(req: ProblemRequest, ctx: GenCtx): MathProblem {
  const { rng, difficulty } = req;
  const edicts = req.edictIds ?? [];
  const deepCongruence = edicts.includes('deep_congruence');
  const isHeresy = ctx.heresyTier !== 'NONE';
  const bits: 4 | 8 = difficulty === 'EASY' || difficulty === 'MEDIUM' ? 4 : 8;
  const mask = bits === 4 ? 0xf : 0xff;
  const pool = bits === 4 ? NC_4BIT : NC_8BIT;
  const widthBadge: '4-BIT' | '8-BIT' = bits === 4 ? '4-BIT' : '8-BIT';

  if (deepCongruence && rng.chance(0.35)) return genNcMod(rng, ctx, true);
  const hasChains = edicts.includes('trial_of_chains');
  if (hasChains && rng.chance(0.65)) return genNcCompound(rng, ctx, bits);

  if (!hasChains && isHeresy) {
    if (difficulty === 'HARD' || difficulty === 'NIGHTMARE') return genNcCompound(rng, ctx, 8);
    if (difficulty === 'MEDIUM') {
      return rng.chance(0.55)
        ? genNcCompound(rng, ctx, 4)
        : genNcBitBinaryOp(rng, ctx, rng.pick(['BIT_AND', 'BIT_OR', 'BIT_XOR'] as const), 8);
    }
    if (rng.chance(0.6)) return genNcCompound(rng, ctx, 4);
  }

  const opsPool: readonly NethercoreOp[] = hasChains
    ? difficulty === 'EASY' || difficulty === 'MEDIUM'
      ? ['BIN2DEC', 'DEC2BIN', 'HEX2DEC']
      : ['BIN2DEC', 'DEC2BIN', 'HEX2DEC', 'HEX2BIN', 'BIN2HEX']
    : difficulty === 'EASY'
      ? isHeresy
        ? ['BIT_NOT', 'BIT_SHIFT', 'HEX2DEC']
        : ['BIN2DEC', 'DEC2BIN', 'BIT_AND', 'BIT_OR', 'BIT_XOR', 'HEX2DEC']
      : difficulty === 'MEDIUM'
        ? ['BIN2DEC', 'DEC2BIN', 'BIT_AND', 'BIT_OR', 'BIT_XOR', 'BIT_NOT', 'BIT_SHIFT', 'HEX2DEC', 'MOD']
        : difficulty === 'HARD'
          ? ['BIN2DEC', 'DEC2BIN', 'HEX2BIN', 'BIN2HEX', 'BIT_AND', 'BIT_OR', 'BIT_XOR', 'BIT_NOT', 'BIT_SHIFT', 'MOD']
          : ['BIN2DEC', 'DEC2BIN', 'HEX2BIN', 'BIN2HEX', 'BIT_AND', 'BIT_OR', 'BIT_XOR', 'BIT_NOT', 'BIT_SHIFT', 'MOD', 'COMPOUND_LOGIC', 'COMPOUND_LOGIC'];

  const op = rng.pick(opsPool);
  if (op === 'MOD') return genNcMod(rng, ctx, deepCongruence);
  if (op === 'COMPOUND_LOGIC') return genNcCompound(rng, ctx, bits);
  if (op === 'BIT_AND' || op === 'BIT_OR' || op === 'BIT_XOR') return genNcBitBinaryOp(rng, ctx, op, bits);
  if (op === 'BIN2DEC') {
    const v = rng.pick(pool);
    return makeNc(ctx, {
      op,
      prompt: `${formatBinary(v, bits, ctx.isRunicVeil)} -> DEC`,
      badge: 'DEC',
      bitWidth: bits,
      inputMode: 'INTEGER',
      expectedValue: v,
      dedupKey: `NC:${bits}:BIN2DEC:${v}`,
      operands: [v],
      intermediateSteps: [v],
      termCount: 1,
    });
  }
  if (op === 'DEC2BIN') {
    const v = rng.pick(pool);
    return makeNc(ctx, {
      op,
      prompt: `${v} -> BIN`,
      badge: widthBadge,
      bitWidth: bits,
      inputMode: 'BINARY',
      expectedValue: v,
      dedupKey: `NC:${bits}:DEC2BIN:${v}`,
      operands: [v],
      intermediateSteps: [v],
      termCount: 1,
    });
  }
  if (op === 'HEX2DEC') {
    const twoDigit = difficulty !== 'EASY' || isHeresy;
    const v = twoDigit ? rng.pick(NC_HEX2) : rng.pick(NC_4BIT);
    return makeNc(ctx, {
      op,
      prompt: `${formatHex(v, twoDigit ? 2 : 1)} -> DEC`,
      badge: 'DEC',
      bitWidth: twoDigit ? 8 : 4,
      inputMode: 'INTEGER',
      expectedValue: v,
      dedupKey: `NC:HEX2DEC:${v}`,
      operands: [v],
      intermediateSteps: [v],
      termCount: 1,
    });
  }
  if (op === 'HEX2BIN') {
    const v = rng.pick(NC_HEX2);
    return makeNc(ctx, {
      op,
      prompt: `${formatHex(v, 2)} -> BIN`,
      badge: '8-BIT',
      bitWidth: 8,
      inputMode: 'BINARY',
      expectedValue: v,
      dedupKey: `NC:8:HEX2BIN:${v}`,
      operands: [v],
      intermediateSteps: [v],
      termCount: 1,
    });
  }
  if (op === 'BIN2HEX') {
    const v = rng.pick(NC_8BIT);
    return makeNc(ctx, {
      op,
      prompt: `${formatBinary(v, 8, ctx.isRunicVeil)} -> HEX`,
      badge: 'HEX',
      bitWidth: 8,
      inputMode: 'HEX',
      expectedValue: v,
      dedupKey: `NC:8:BIN2HEX:${v}`,
      operands: [v],
      intermediateSteps: [v],
      termCount: 1,
    });
  }
  if (op === 'BIT_NOT') {
    const a = rng.pick(pool);
    const ans = (~a) & mask;
    return makeNc(ctx, {
      op,
      prompt: `~${formatBinary(a, bits, ctx.isRunicVeil)}`,
      badge: widthBadge,
      bitWidth: bits,
      inputMode: 'BINARY',
      expectedValue: ans,
      dedupKey: `NC:${bits}:BIT_NOT:${a}`,
      operands: [a],
      intermediateSteps: [ans],
      termCount: 1,
    });
  }
  const a = rng.pick(pool);
  const shift = rng.nextInt(1, bits === 4 ? 2 : 3);
  const isLeft = rng.chance(0.5);
  const ans = isLeft ? (a << shift) & mask : a >>> shift;
  const sym = isLeft ? '<<' : '>>';
  return makeNc(ctx, {
    op: 'BIT_SHIFT',
    prompt: `${formatBinary(a, bits, ctx.isRunicVeil)} ${sym} ${shift}`,
    badge: widthBadge,
    bitWidth: bits,
    inputMode: 'BINARY',
    expectedValue: ans,
    dedupKey: `NC:${bits}:BIT_SHIFT:${sym}:${a},${shift}`,
    operands: [a, shift],
    intermediateSteps: [ans],
    termCount: 2,
  });
}

export function buildNethercoreFallbacks(req: ProblemRequest, ctx: GenCtx): MathProblem[] {
  const bits: 4 | 8 = req.difficulty === 'EASY' || req.difficulty === 'MEDIUM' ? 4 : 8;
  const badge: '4-BIT' | '8-BIT' = bits === 4 ? '4-BIT' : '8-BIT';
  const [a1, b1] = bits === 4 ? [0b1011, 0b0110] : [0b10110101, 0b01101100];
  const [a2, b2] = bits === 4 ? [0b1101, 0b0101] : [0b11010011, 0b01011010];
  return [
    makeNc(ctx, {
      op: 'BIT_XOR',
      prompt: `${formatBinary(a1, bits, ctx.isRunicVeil)} ^ ${formatBinary(b1, bits, ctx.isRunicVeil)}`,
      badge,
      bitWidth: bits,
      inputMode: 'BINARY',
      expectedValue: a1 ^ b1,
      dedupKey: `NC:${bits}:BIT_XOR:${sortedNums([a1, b1])}`,
      operands: [a1, b1],
      intermediateSteps: [a1 ^ b1],
      termCount: 2,
    }),
    makeNc(ctx, {
      op: 'BIT_AND',
      prompt: `${formatBinary(a2, bits, ctx.isRunicVeil)} & ${formatBinary(b2, bits, ctx.isRunicVeil)}`,
      badge,
      bitWidth: bits,
      inputMode: 'BINARY',
      expectedValue: a2 & b2,
      dedupKey: `NC:${bits}:BIT_AND:${sortedNums([a2, b2])}`,
      operands: [a2, b2],
      intermediateSteps: [a2 & b2],
      termCount: 2,
    }),
  ];
}
