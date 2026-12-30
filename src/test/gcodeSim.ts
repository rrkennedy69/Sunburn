/**
 * Tiny G-code interpreter for tests: replays a program the way GRBL would and
 * reports what the beam actually burns, so assertions describe the workpiece
 * instead of the text of the program.
 */
export interface SimMove {
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** S value while moving (0 when the beam is off). */
  s: number;
  feed: number;
}

export interface SimDwell {
  seconds: number;
  /** S value while stationary: M4 switches the beam off when not moving. */
  s: number;
}

export interface SimResult {
  moves: SimMove[];
  /** Moves with the beam on. */
  lit: SimMove[];
  dwells: SimDwell[];
}

export function simulateGcode(lines: string[]): SimResult {
  let x = 0;
  let y = 0;
  let s = 0;
  let feed = 0;
  let mode = 'M5' as 'M3' | 'M4' | 'M5';
  const moves: SimMove[] = [];
  const dwells: SimDwell[] = [];

  for (const raw of lines) {
    const line = raw.replace(/;.*$/, '').trim();
    if (!line) continue;
    const word = (letter: string): number | null => {
      const m = new RegExp(`${letter}(-?[\\d.]+)`).exec(line);
      return m ? Number(m[1]) : null;
    };
    const m = /\bM([345])\b/.exec(line);
    if (m) mode = `M${m[1]}` as typeof mode;
    s = word('S') ?? s;
    if (/^G4\b/.test(line)) {
      dwells.push({ seconds: word('P') ?? 0, s: mode === 'M3' ? s : 0 });
      continue;
    }
    feed = word('F') ?? feed;
    if (!/^G[01]\b/.test(line)) continue;
    const nx = word('X') ?? x;
    const ny = word('Y') ?? y;
    if (nx !== x || ny !== y) {
      const cutting = /^G1\b/.test(line) && mode !== 'M5';
      moves.push({ from: { x, y }, to: { x: nx, y: ny }, s: cutting ? s : 0, feed });
    }
    x = nx;
    y = ny;
  }
  return { moves, lit: moves.filter((move) => move.s > 0), dwells };
}
