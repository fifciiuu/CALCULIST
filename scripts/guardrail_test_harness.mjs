import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { API } from 'typescript/unstable/sync';
import {
  checkSecretPrefixes,
  checkSourceFileAst,
} from './guardrail_rules.mjs';

export function runAstGuardrailProbe(sourceCode, relFile = 'src/probe.ts') {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'calculist-guardrail-'));
  try {
    const absFile = path.join(tmpRoot, relFile);
    fs.mkdirSync(path.dirname(absFile), { recursive: true });
    fs.writeFileSync(
      path.join(tmpRoot, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: { target: 'ES2022', module: 'ESNext', strict: false },
        include: ['src/**/*.ts'],
      }),
    );
    fs.writeFileSync(absFile, sourceCode);

    const violations = [];
    const api = new API({ cwd: tmpRoot });
    try {
      const snapshot = api.updateSnapshot({ openProject: 'tsconfig.json' });
      const project = snapshot.getProjects()[0];
      const sf = project.program.getSourceFile(absFile);
      checkSourceFileAst(tmpRoot, sf, absFile, (rule, _f, line, col, detail) => {
        violations.push({ rule, detail, line, col });
      });
    } finally {
      api.close();
    }
    return violations;
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

export function runSecretGuardrailProbe(text, relFile = 'tests/secret_probe.txt') {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'calculist-secret-'));
  try {
    const absFile = path.join(tmpRoot, 'probe.txt');
    fs.writeFileSync(absFile, text);
    const violations = [];
    checkSecretPrefixes(absFile, relFile, (rule, _f, line, col, detail) => {
      violations.push({ rule, detail, line, col });
    });
    return violations;
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}
