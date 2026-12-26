import { describe, expect, it } from 'vitest';
import { SeededRng } from '../src/core/rng.ts';
import type { MathProblem } from '../src/core/types.ts';
import {
  OVERWORLD_BASE_TIME_SEC,
  OVERWORLD_HERESY_TIME_SEC,
  generateProblem,
  isTrivialOverworldInt,
} from '../src/core/math/math_engine.ts';

function evalPrecedence(expr: string): number {
  const tokens: string[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i] as string;
    if (ch === ' ') {
      i += 1;
      continue;
    }
    if ('()+-×÷%'.includes(ch)) {
      tokens.push(ch);
      i += 1;
      continue;
    }
    let end = i;
    while (end < expr.length && /[0-9.]/.test(expr[end] as string)) end += 1;
    tokens.push(expr.slice(i, end));
    i = end;
  }

  let pos = 0;
  const parseFactor = (): number => {
    if (tokens[pos] === '(') {
      pos += 1;
      const v = parseExpr();
      pos += 1;
      return v;
    }
    const v = Number(tokens[pos]);
    pos += 1;
    return v;
  };
  const parseTerm = (): number => {
    let acc = parseFactor();
    while (pos < tokens.length && (tokens[pos] === '×' || tokens[pos] === '÷' || tokens[pos] === '%')) {
      const op = tokens[pos] as string;
      pos += 1;
      const rhs = parseFactor();
      acc = op === '×' ? acc * rhs : op === '÷' ? acc / rhs : acc % rhs;
    }
    return acc;
  };
  const parseExpr = (): number => {
    let acc = parseTerm();
    while (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
      const op = tokens[pos] as string;
      pos += 1;
      const rhs = parseTerm();
      acc = op === '+' ? acc + rhs : acc - rhs;
    }
    return acc;
  };
  return parseExpr();
}

function countThreeDigitOperands(p: MathProblem): number {
  return p.operands.filter((n) => n >= 100 && n <= 999).length;
}

describe('Raised Overworld Difficulty Ladder (Pass 1C-FIX-B)', () => {
  it('evaluates standard ×/÷/% before +/- precedence and parentheses in the independent oracle', () => {
    expect(evalPrecedence('17 + 124 ÷ 4')).toBe(48);
    expect(evalPrecedence('250 - 144 ÷ 12')).toBe(238);
    expect(evalPrecedence('14 + 132 × 3')).toBe(410);
    expect(evalPrecedence('18 × 6 - 12 × 4')).toBe(60);
    expect(evalPrecedence('144 ÷ 12 × 7')).toBe(84);
    expect(evalPrecedence('75 % 8 + 19')).toBe(22);
    expect(evalPrecedence('(14 + 6) × 3 - 5')).toBe(55);
  });

  it('EASY: enforces genuine onboarding floor (operands >= 3, ADD/SUB <= 25, MUL <= 12, 2 terms / 3 on Heresy)', () => {
    const rng = new SeededRng(101);
    let sawNormal = 0;
    let sawHeresy = 0;
    for (let i = 0; i < 1200; i += 1) {
      const p = generateProblem({ realm: 'OVERWORLD', difficulty: 'EASY', rng });
      expect(evalPrecedence(p.prompt)).toBe(p.expectedValue);
      expect(Number.isInteger(p.expectedValue)).toBe(true);
      expect(p.expectedValue).toBeGreaterThanOrEqual(1);
      for (const n of p.operands) {
        expect(isTrivialOverworldInt(n)).toBe(false);
        expect(n).toBeGreaterThanOrEqual(3);
        expect(n).toBeLessThanOrEqual(25);
      }
      if (p.heresyTier === 'NONE') {
        sawNormal += 1;
        expect(p.timeLimitSec).toBe(OVERWORLD_BASE_TIME_SEC);
        expect(p.termCount).toBe(2);
        if (p.op === 'MUL') {
          for (const n of p.operands) expect(n).toBeLessThanOrEqual(12);
        }
      } else {
        sawHeresy += 1;
        expect(p.timeLimitSec).toBe(OVERWORLD_HERESY_TIME_SEC);
        expect(p.termCount).toBe(3);
      }
    }
    expect(sawNormal).toBeGreaterThan(900);
    expect(sawHeresy).toBeGreaterThan(40);
  });

  it('MEDIUM: drops trivial 1-digit ADD/SUB, enforces 2-digit ADD/SUB (15-79), MUL bounds, exact DIV <= 156, and 3-term chains', () => {
    const rng = new SeededRng(202);
    let sawAdd = 0;
    let sawSub = 0;
    let sawMul = 0;
    let sawDiv = 0;
    let sawChain = 0;
    for (let i = 0; i < 2000; i += 1) {
      const p = generateProblem({ realm: 'OVERWORLD', difficulty: 'MEDIUM', rng });
      expect(evalPrecedence(p.prompt)).toBe(p.expectedValue);
      expect(Number.isInteger(p.expectedValue)).toBe(true);
      expect(p.expectedValue).toBeGreaterThanOrEqual(1);
      if (p.op === 'ADD') {
        sawAdd += 1;
        for (const n of p.operands) {
          expect(n).toBeGreaterThanOrEqual(15);
          expect(n).toBeLessThanOrEqual(79);
        }
      } else if (p.op === 'SUB') {
        sawSub += 1;
        for (const n of p.operands) {
          expect(n).toBeGreaterThanOrEqual(15);
          expect(n).toBeLessThanOrEqual(79);
        }
      } else if (p.op === 'MUL') {
        sawMul += 1;
        const [a, b] = p.operands as [number, number];
        const sq = a >= 4 && a <= 12 && b >= 4 && b <= 12;
        const rect = a >= 12 && a <= 24 && b >= 3 && b <= 8;
        expect(sq || rect).toBe(true);
      } else if (p.op === 'DIV') {
        sawDiv += 1;
        expect(p.operands[0]).toBeLessThanOrEqual(156);
      } else if (p.tags.isChained) {
        sawChain += 1;
        expect(p.termCount).toBeGreaterThanOrEqual(3);
      }
    }
    expect(sawAdd).toBeGreaterThan(100);
    expect(sawSub).toBeGreaterThan(100);
    expect(sawMul).toBeGreaterThan(100);
    expect(sawDiv).toBeGreaterThan(100);
    expect(sawChain).toBeGreaterThan(600);
  });

  it('HARD: eliminates 3-term pure +/- completely and exercises ×/÷ chains, 4-term mixed, Heresy two-product, and real MOD', () => {
    const rng = new SeededRng(303);
    let sawMulChain = 0;
    let sawDivChain = 0;
    let sawFourTerm = 0;
    let sawTwoProduct = 0;
    let sawMod = 0;
    let sawChainedMod = 0;

    for (let i = 0; i < 2500; i += 1) {
      const forceHeresy = i % 5 === 0;
      const p = generateProblem({
        realm: 'OVERWORLD',
        difficulty: 'HARD',
        rng,
        forceUltimateHeresy: forceHeresy,
        edictIds: i % 7 === 0 ? ['trial_of_chains'] : [],
      });
      expect(evalPrecedence(p.prompt)).toBe(p.expectedValue);
      expect(Number.isInteger(p.expectedValue)).toBe(true);
      expect(p.expectedValue).toBeGreaterThanOrEqual(1);
      expect(p.op).not.toBe('HARD_CHAIN_ADD');
      expect(p.op).not.toBe('HARD_CHAIN_SUB');
      expect(/[×÷%]/.test(p.prompt)).toBe(true);

      const mulCount = (p.prompt.match(/×/g) ?? []).length;
      if (mulCount >= 2) sawTwoProduct += 1;
      if (p.prompt.includes('×')) sawMulChain += 1;
      if (p.prompt.includes('÷')) {
        sawDivChain += 1;
        expect(Math.max(...p.operands)).toBeLessThanOrEqual(240);
      }
      if (p.termCount >= 4) sawFourTerm += 1;
      if (p.op === 'MOD') {
        sawMod += 1;
        expect(p.operands[0]).toBeGreaterThanOrEqual(35);
        expect(p.operands[0]).toBeLessThanOrEqual(149);
        expect(p.operands[1]).toBeGreaterThanOrEqual(6);
        expect(p.operands[1]).toBeLessThanOrEqual(13);
        if (p.termCount === 3) sawChainedMod += 1;
      }
    }

    expect(sawMulChain).toBeGreaterThan(800);
    expect(sawDivChain).toBeGreaterThan(300);
    expect(sawFourTerm).toBeGreaterThan(500);
    expect(sawTwoProduct).toBeGreaterThan(120);
    expect(sawMod).toBeGreaterThan(150);
    expect(sawChainedMod).toBeGreaterThan(80);
  });

  it('NIGHTMARE: upholds ~65% 3-digit ×/÷ distribution (~25-30% sparse 2x 3-digit), zero pure +/- slogs, Heresy escalation, and ~35% Hard+ mix', () => {
    const rng = new SeededRng(404);
    const total = 3000;
    let threeDigitMulDiv = 0;
    let sparseTwoThreeDigit = 0;
    let threeDigitFirst = 0;
    let threeDigitNonFirst = 0;
    let hardPlusTwoProd = 0;
    let hardPlusFourTerm = 0;
    let hardPlusMod = 0;

    for (let i = 0; i < total; i += 1) {
      const p = generateProblem({ realm: 'OVERWORLD', difficulty: 'NIGHTMARE', rng });
      expect(evalPrecedence(p.prompt)).toBe(p.expectedValue);
      expect(Number.isInteger(p.expectedValue)).toBe(true);
      expect(p.expectedValue).toBeGreaterThanOrEqual(1);
      expect(/[×÷%]/.test(p.prompt)).toBe(true);
      for (const step of p.intermediateSteps) {
        expect(Number.isInteger(step)).toBe(true);
        expect(step).toBeGreaterThan(0);
      }

      const d3 = countThreeDigitOperands(p);
      const hasMulOrDiv = p.prompt.includes('×') || p.prompt.includes('÷');
      if (d3 > 0 && hasMulOrDiv) {
        threeDigitMulDiv += 1;
        expect(d3).toBeLessThanOrEqual(2);
        if (d3 === 2) sparseTwoThreeDigit += 1;
        if ((p.operands[0] ?? 0) >= 100) threeDigitFirst += 1;
        if (p.operands.slice(1).some((n) => n >= 100)) threeDigitNonFirst += 1;
      } else {
        if (p.op === 'MOD') hardPlusMod += 1;
        if ((p.prompt.match(/×/g) ?? []).length >= 2) hardPlusTwoProd += 1;
        if (p.termCount >= 4) hardPlusFourTerm += 1;
      }
    }

    const share3d = threeDigitMulDiv / total;
    const shareTwo3d = sparseTwoThreeDigit / threeDigitMulDiv;
    expect(share3d).toBeGreaterThan(0.58);
    expect(share3d).toBeLessThan(0.72);
    expect(shareTwo3d).toBeGreaterThan(0.20);
    expect(shareTwo3d).toBeLessThan(0.36);
    expect(threeDigitFirst).toBeGreaterThan(500);
    expect(threeDigitNonFirst).toBeGreaterThan(300);
    expect(hardPlusTwoProd).toBeGreaterThan(200);
    expect(hardPlusFourTerm).toBeGreaterThan(200);
    expect(hardPlusMod).toBeGreaterThan(150);

    const heresyRng = new SeededRng(505);
    let sawEscalatedFactor = 0;
    let sawAppendedTerm = 0;
    for (let i = 0; i < 600; i += 1) {
      const p = generateProblem({
        realm: 'OVERWORLD',
        difficulty: 'NIGHTMARE',
        rng: heresyRng,
        forceUltimateHeresy: true,
      });
      expect(p.timeLimitSec).toBe(OVERWORLD_HERESY_TIME_SEC);
      expect(evalPrecedence(p.prompt)).toBe(p.expectedValue);
      if (countThreeDigitOperands(p) > 0 && (p.prompt.includes('×') || p.prompt.includes('÷'))) {
        if (p.operands.some((n) => n >= 12 && n <= 15) && p.termCount === 3) {
          sawEscalatedFactor += 1;
        }
        if (p.termCount >= 4) sawAppendedTerm += 1;
      }
    }
    expect(sawEscalatedFactor).toBeGreaterThan(40);
    expect(sawAppendedTerm).toBeGreaterThan(100);
  });
});
