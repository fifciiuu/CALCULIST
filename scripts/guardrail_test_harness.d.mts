export interface GuardrailProbeViolation {
  readonly rule: string;
  readonly detail: string;
  readonly line: number;
  readonly col: number;
}

export function runAstGuardrailProbe(
  sourceCode: string,
  relFile?: string,
): readonly GuardrailProbeViolation[];

export function runSecretGuardrailProbe(
  text: string,
  relFile?: string,
): readonly GuardrailProbeViolation[];
