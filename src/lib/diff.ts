export type DiffOp = 'equal' | 'add' | 'remove';

export interface DiffLine {
  op: DiffOp;
  text: string;
  oldNumber?: number;
  newNumber?: number;
}

export interface DiffStats {
  additions: number;
  deletions: number;
}

function lcsTable(a: string[], b: string[]): number[][] {
  const m = a.length;
  const n = b.length;
  const table: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0),
  );
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        table[i][j] = table[i + 1][j + 1] + 1;
      } else {
        table[i][j] = Math.max(table[i + 1][j], table[i][j + 1]);
      }
    }
  }
  return table;
}

export function diffLines(oldText: string, newText: string): DiffLine[] {
  const oldLines = oldText.split('\n');
  const newLines = newText.split('\n');
  const table = lcsTable(oldLines, newLines);
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let oldNum = 1;
  let newNum = 1;
  while (i < oldLines.length && j < newLines.length) {
    if (oldLines[i] === newLines[j]) {
      out.push({ op: 'equal', text: oldLines[i], oldNumber: oldNum, newNumber: newNum });
      i++;
      j++;
      oldNum++;
      newNum++;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      out.push({ op: 'remove', text: oldLines[i], oldNumber: oldNum });
      i++;
      oldNum++;
    } else {
      out.push({ op: 'add', text: newLines[j], newNumber: newNum });
      j++;
      newNum++;
    }
  }
  while (i < oldLines.length) {
    out.push({ op: 'remove', text: oldLines[i], oldNumber: oldNum });
    i++;
    oldNum++;
  }
  while (j < newLines.length) {
    out.push({ op: 'add', text: newLines[j], newNumber: newNum });
    j++;
    newNum++;
  }
  return out;
}

export function diffStats(lines: DiffLine[]): DiffStats {
  let additions = 0;
  let deletions = 0;
  for (const l of lines) {
    if (l.op === 'add') additions++;
    else if (l.op === 'remove') deletions++;
  }
  return { additions, deletions };
}
