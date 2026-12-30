// GFM table の構文記号を読み上げ対象から外す。
//
// delimiter row (`| --- | :---: |`) は複数文字なので chunk 境界で分断され得る。そのため
// 行の範囲は body 全体に対して求め、既存の image / link と同じ source range 除去に乗せる。
// 一方 pipe は 1 文字で分断されないため、chunk text に対する置換で十分安全。
// pipe は削除ではなく空白に置換する。`|A|B|` のような詰めた表でセルが連結するのを防ぐ。

type MarkdownTableSourceRange = {
  endOffset: number;
  startOffset: number;
};

const tableDelimiterCellPattern = /^\s*:?-+:?\s*$/;
const tablePipePattern = /\\?\|/g;

export function findMarkdownTableDelimiterRowRanges(
  text: string,
): MarkdownTableSourceRange[] {
  const ranges: MarkdownTableSourceRange[] = [];
  let lineStart = 0;
  let previousLine: string | null = null;

  for (;;) {
    const lineBreak = text.indexOf("\n", lineStart);
    const lineEnd = lineBreak === -1 ? text.length : lineBreak;
    const line = text.slice(lineStart, lineEnd);

    if (isTableDelimiterRow(line) && (previousLine?.includes("|") ?? false)) {
      ranges.push({ endOffset: lineEnd, startOffset: lineStart });
    }

    if (lineBreak === -1) {
      return ranges;
    }
    previousLine = line;
    lineStart = lineBreak + 1;
  }
}

export function removeMarkdownTableDelimiterRows(text: string): string {
  const ranges = findMarkdownTableDelimiterRowRanges(text);
  if (ranges.length === 0) {
    return text;
  }

  let output = "";
  let cursor = 0;
  for (const range of ranges) {
    output += text.slice(cursor, range.startOffset);
    cursor = range.endOffset;
  }
  return output + text.slice(cursor);
}

export function removeMarkdownTablePipes(text: string): string {
  return text.replace(tablePipePattern, " ");
}

function isTableDelimiterRow(line: string): boolean {
  if (!line.includes("|")) {
    return false;
  }

  const inner = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells = inner.split("|");
  return cells.every((cell) => tableDelimiterCellPattern.test(cell));
}
