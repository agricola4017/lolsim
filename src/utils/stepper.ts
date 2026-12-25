/** Number handling for the Stepper control. */

export interface StepRange {
  min: number;
  max: number;
  step: number;
}

function decimalsOf(n: number): number {
  const [mantissa, exponent] = String(n).split('e');
  return Math.max(0, (mantissa.split('.')[1]?.length ?? 0) - Number(exponent ?? 0));
}

/** Drop floating-point noise, so 0.1 + 0.2 reads 0.3. */
export function tidyNumber(n: number): number {
  return Number(n.toFixed(6));
}

/** Round to the nearest step (counted from min) and keep inside the range. */
export function snapValue(value: number, { min, max, step }: StepRange): number {
  const snapped = min + Math.round((value - min) / step) * step;
  const places = Math.max(decimalsOf(step), decimalsOf(min));
  return Math.min(max, Math.max(min, Number(snapped.toFixed(places))));
}

/** The next step up (1) or down (-1). A value between two steps moves to the nearer one that way. */
export function stepValue(value: number, direction: 1 | -1, range: StepRange): number {
  const at = tidyNumber((value - range.min) / range.step);
  const next = direction > 0 ? Math.floor(at) + 1 : Math.ceil(at) - 1;
  return snapValue(range.min + next * range.step, range);
}

/** A typed number, or null if the text isn't one. A decimal comma is accepted. */
export function parseTyped(text: string): number | null {
  const cleaned = text.trim().replace(',', '.');
  if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(cleaned)) return null;
  return Number(cleaned);
}
