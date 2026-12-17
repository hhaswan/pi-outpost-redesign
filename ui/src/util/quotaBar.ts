import { stripAnsi } from "./ansi";

/**
 * Some extensions print a quota meter as a run of Unicode block glyphs
 * ("░░░▓▓░░░ 4%") rather than a number alone — readable in a terminal, meaningless
 * to a screen reader and under 3:1 contrast on the light theme (the glyphs render
 * no darker than the dim text around them). The extension's own output cannot be
 * changed from here, so this recognises the pattern and reports what a
 * `role="progressbar"` needs instead: the text split around the glyph run, and a
 * percent read from an explicit "NN%" on the line or, failing that, from how much
 * of the run is drawn with the "filled" glyphs.
 */
export interface QuotaBar {
  before: string;
  after: string;
  percent: number;
}

const BAR_RUN = /[█▓▒░▉▊▋▌▍▎▏]{3,}/;
const FILLED_GLYPHS = new Set(["█", "▓", "▉", "▊", "▋"]);

export function parseQuotaBar(text: string): QuotaBar | null {
  const stripped = stripAnsi(text);
  const match = stripped.match(BAR_RUN);
  if (!match || match.index === undefined) return null;
  const bar = match[0];
  const before = stripped.slice(0, match.index).trim();
  const after = stripped.slice(match.index + bar.length).trim();

  const explicit = stripped.match(/(\d{1,3}(?:\.\d+)?)\s*%/);
  const percent = explicit
    ? Math.min(100, Math.max(0, parseFloat(explicit[1])))
    : Math.round(([...bar].filter((glyph) => FILLED_GLYPHS.has(glyph)).length / bar.length) * 100);

  return { before, after, percent };
}
