// HTML の `<table>` を GFM pipe table へ変換する。
//
// 取り込み後の本文は Reader が GFM table として描画し、読み上げ側は構文記号を外して
// セル本文だけを読む。したがってここでの責務は「妥当な GFM を組み立てること」に尽きる。
//
// 対象は素直な矩形テーブルのみ。colspan / rowspan は GFM に対応構文が無いため値を複製
// せずそのまま並べる（近似で崩すより、崩れ方が読める方を選ぶ）。

// セル本文の inline markdown 化は articleImport 側が持つため、循環 import を避けて注入する。
type RenderCellMarkdown = (cell: Element) => string;

type CellAlignment = "left" | "center" | "right" | null;

const alignmentDataAttribute = "data-atodekiku-align";

// Readability は presentational 属性（`style` / `align`）を落とすが `data-*` は残す。
// 変換は Readability の出力に対して走るため、取り込み前に alignment を data 属性へ退避する。
// class 由来の text-align は外部 CSS を読まないと解決できないので対象外。
export function markTableCellAlignments(document: Document): void {
  for (const cell of Array.from(document.querySelectorAll("th,td"))) {
    const alignment = readPresentationalAlignment(cell);
    if (alignment) {
      cell.setAttribute(alignmentDataAttribute, alignment);
    }
  }
}

export function tableToMarkdown(
  element: Element,
  renderCell: RenderCellMarkdown,
): string {
  const rows = collectRows(element);
  const cellRows = rows.map((row) =>
    collectCells(row).map((cell) => escapeCellText(renderCell(cell))),
  );
  const columnCount = cellRows.reduce(
    (max, cells) => Math.max(max, cells.length),
    0,
  );
  if (columnCount === 0) {
    return "";
  }

  const [headerCells = [], ...bodyRows] = cellRows;
  const alignments = collectAlignments(rows[0], columnCount);

  return [
    formatRow(headerCells, columnCount),
    formatDelimiterRow(alignments),
    ...bodyRows.map((cells) => formatRow(cells, columnCount)),
  ].join("\n");
}

// 入れ子テーブルの行を吸い込まないよう、直下の構造だけを辿る。
function collectRows(element: Element): Element[] {
  return Array.from(element.children).flatMap((child) => {
    const tagName = child.tagName.toLowerCase();
    if (tagName === "tr") {
      return [child];
    }
    if (tagName === "thead" || tagName === "tbody" || tagName === "tfoot") {
      return Array.from(child.children).filter(
        (row) => row.tagName.toLowerCase() === "tr",
      );
    }

    return [];
  });
}

function collectCells(row: Element): Element[] {
  return Array.from(row.children).filter((cell) => {
    const tagName = cell.tagName.toLowerCase();
    return tagName === "th" || tagName === "td";
  });
}

function collectAlignments(
  headerRow: Element | undefined,
  columnCount: number,
): CellAlignment[] {
  const cells = headerRow ? collectCells(headerRow) : [];

  return Array.from(
    { length: columnCount },
    (_, index) => cellAlignment(cells[index]) ?? null,
  );
}

function cellAlignment(cell: Element | undefined): CellAlignment {
  if (!cell) {
    return null;
  }

  return (
    normalizeAlignment(cell.getAttribute(alignmentDataAttribute)) ??
    readPresentationalAlignment(cell)
  );
}

function readPresentationalAlignment(cell: Element): CellAlignment {
  const styleAlign = (cell as HTMLElement).style?.textAlign ?? "";
  return normalizeAlignment(styleAlign || cell.getAttribute("align"));
}

function normalizeAlignment(value: string | null | undefined): CellAlignment {
  const normalized = (value ?? "").toLowerCase();

  return normalized === "left" ||
    normalized === "center" ||
    normalized === "right"
    ? normalized
    : null;
}

// GFM のセル内では `|` がそのまま区切りになるためエスケープする。改行は呼び出し側の
// normalize で空白に畳まれている前提。
function escapeCellText(text: string): string {
  return text.replace(/\|/g, "\\|");
}

function formatRow(cells: string[], columnCount: number): string {
  const padded = Array.from(
    { length: columnCount },
    (_, index) => cells[index] ?? "",
  );

  return `| ${padded.join(" | ")} |`;
}

function formatDelimiterRow(alignments: CellAlignment[]): string {
  return `| ${alignments.map(delimiterCell).join(" | ")} |`;
}

function delimiterCell(alignment: CellAlignment): string {
  if (alignment === "left") {
    return ":---";
  }
  if (alignment === "center") {
    return ":---:";
  }
  if (alignment === "right") {
    return "---:";
  }

  return "---";
}
