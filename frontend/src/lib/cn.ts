/** Join class names, skipping falsy values. */
export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export const EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];
export const QUART: [number, number, number, number] = [0.76, 0, 0.24, 1];

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Split copy on *emphasis* markers into words, flagging italic runs. */
export interface Token {
  word: string;
  italic: boolean;
  /** True when the word touches the previous one (no space between), e.g. "*names*." */
  glue: boolean;
}
export function tokenise(text: string): Token[] {
  const out: Token[] = [];
  let prevEndsWithSpace = true;
  text.split(/(\*[^*]+\*)/).forEach((chunk) => {
    if (!chunk) return;
    const italic = chunk.startsWith('*') && chunk.endsWith('*');
    const clean = italic ? chunk.slice(1, -1) : chunk;
    const startsWithSpace = /^\s/.test(clean);
    clean
      .split(/\s+/)
      .filter(Boolean)
      .forEach((word, i) => out.push({ word, italic, glue: i === 0 && !startsWithSpace && !prevEndsWithSpace }));
    prevEndsWithSpace = /\s$/.test(clean);
  });
  return out;
}

/** Words that touch (a closing "." after italic text) travel together and never break apart. */
export function groupTokens(tokens: Token[]): { t: Token; i: number }[][] {
  const groups: { t: Token; i: number }[][] = [];
  tokens.forEach((t, i) => {
    if (t.glue && groups.length) groups[groups.length - 1]!.push({ t, i });
    else groups.push([{ t, i }]);
  });
  return groups;
}

export function plain(text: string): string {
  return text.replace(/\*/g, '');
}
