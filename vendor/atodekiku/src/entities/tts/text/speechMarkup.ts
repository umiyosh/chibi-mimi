// 本文の絵文字と HTML タグ（#672）。Irodori と Pocket TTS は読まない（Rust の
// chunking/html_tags.rs と irodori_text_normalizer/emoji.rs）。それだけのチャンクは、
// どの provider でも読むものが無いとして扱う。合成を頼むと空の発話テキストで失敗するため。

// Rust の HTML_ELEMENT_NAMES と同じ一覧。contracts/speech-markup.json で突き合わせる。
export const htmlElementNamesLeftOutOfSpeech = [
  "a",
  "abbr",
  "article",
  "aside",
  "audio",
  "b",
  "blockquote",
  "br",
  "center",
  "cite",
  "code",
  "dd",
  "del",
  "details",
  "div",
  "dl",
  "dt",
  "em",
  "figcaption",
  "figure",
  "font",
  "footer",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "i",
  "iframe",
  "img",
  "ins",
  "kbd",
  "li",
  "main",
  "mark",
  "nav",
  "ol",
  "p",
  "picture",
  "pre",
  "q",
  "s",
  "section",
  "small",
  "source",
  "span",
  "strike",
  "strong",
  "sub",
  "summary",
  "sup",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
  "u",
  "ul",
  "video",
  "wbr",
] as const;

const htmlElementNames = new Set<string>(htmlElementNamesLeftOutOfSpeech);
// 空白は Rust の u8::is_ascii_whitespace と同じ ASCII の 5 文字に限る。
// ZWJ・異体字セレクタ・キーキャップは結合文字なので、文字クラスの外に置く。
const emojiPattern =
  /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u{E0020}-\u{E007F}]|\u200D|\uFE0E|\uFE0F|\u20E3/gu;

let htmlTagScanCount = 0;

// 記事の本文ごとのタグ範囲。再生・先読み・事前合成はチャンクごとに同じ本文を渡すので、本文を
// 1 回だけ走査する。本文の文字列そのものをキーにするので、本文を書き換えた記事は必ず走査し直す。
// 開いている記事と先読み・事前合成中の記事が収まる件数に限り、古い順に捨てる。
const bodyTagRangeCacheLimit = 8;
const bodyTagRangeCache = new Map<string, readonly TextRange[]>();

// テスト専用。本文全体のタグ走査の回数を数える。
export const speechMarkupScanStatsForTest = {
  reset(): void {
    htmlTagScanCount = 0;
  },
  scans(): number {
    return htmlTagScanCount;
  },
  cachedBodies(): number {
    return bodyTagRangeCache.size;
  },
};

export type TextRange = { endOffset: number; startOffset: number };

type PositionedChunk = {
  endOffset?: number;
  startOffset?: number;
  text: string;
};

// 本文のタグの範囲（UTF-16 offset）。Rust の find_html_tag_ranges と同じ規則で、左から 1 回
// だけ走査する（入力長に線形）。inline code とタグは先に始まった方が勝つので、inline code の
// 中のタグはタグの説明として残る。inline code は backtick の列で始まり、同じ行にある同じ長さの
// 次の列で閉じる。引用符で囲んだ属性値の中の `>` はタグを閉じない。属性値に `<` は入れない。
// 閉じない引用符は次の `<` で失敗するので、どの文字も 2 つのタグからは読まれない。
export function findHtmlTagRanges(text: string): TextRange[] {
  htmlTagScanCount += 1;
  const closers = new CodeSpanClosers(text);
  const ranges: TextRange[] = [];
  let lineEnd = 0;
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (char === "`") {
      if (lineEnd <= index) {
        lineEnd = nextNewline(text, index);
      }
      const { closer, runLength } = closers.closerForRunAt(index);
      index =
        closer !== undefined && closer < lineEnd
          ? closer + runLength
          : index + runLength;
    } else if (char === "<") {
      const end = htmlTagEnd(text, index);
      if (end === undefined) {
        index += 1;
      } else {
        ranges.push({ endOffset: end, startOffset: index });
        index = end;
      }
    } else {
      index += 1;
    }
  }
  return ranges;
}

// タグを同じ長さの空白にする。後段が本文の offset で範囲を切り出すため、位置を変えない。
export function blankHtmlTags(text: string): string {
  return blankRanges(text, 0, findHtmlTagRanges(text));
}

// 本文から切り出したチャンクのタグを空白にする。タグは本文全体で探すので、チャンクの境界が
// タグや inline code の途中にあっても、切り出した側だけを見て読み違えない。
export function blankHtmlTagsInArticleChunk(
  body: string,
  chunk: PositionedChunk,
): string {
  const { endOffset, startOffset, text } = chunk;
  if (
    typeof startOffset !== "number" ||
    typeof endOffset !== "number" ||
    endOffset - startOffset !== text.length
  ) {
    return blankHtmlTags(text);
  }
  return blankRanges(text, startOffset, bodyTagRanges(body));
}

function bodyTagRanges(body: string): readonly TextRange[] {
  const cached = bodyTagRangeCache.get(body);
  if (cached) {
    bodyTagRangeCache.delete(body);
    bodyTagRangeCache.set(body, cached);
    return cached;
  }
  const ranges = findHtmlTagRanges(body);
  bodyTagRangeCache.set(body, ranges);
  for (const oldest of bodyTagRangeCache.keys()) {
    if (bodyTagRangeCache.size <= bodyTagRangeCacheLimit) {
      break;
    }
    bodyTagRangeCache.delete(oldest);
  }
  return ranges;
}

// 範囲は並んでいて重ならない。チャンクに掛かる最初の範囲を二分探索で引き、チャンクの後ろの
// 範囲に来たら止める。チャンク 1 つの処理は本文のタグの数によらない。
function blankRanges(
  text: string,
  textStart: number,
  ranges: readonly TextRange[],
): string {
  const textEnd = textStart + text.length;
  let output = "";
  let cursor = 0;
  for (
    let index = firstRangeEndingAfter(ranges, textStart);
    index < ranges.length && ranges[index].startOffset < textEnd;
    index += 1
  ) {
    const start = Math.max(ranges[index].startOffset - textStart, cursor);
    const end = Math.min(ranges[index].endOffset - textStart, text.length);
    output += text.slice(cursor, start) + " ".repeat(end - start);
    cursor = end;
  }
  return output + text.slice(cursor);
}

function firstRangeEndingAfter(
  ranges: readonly TextRange[],
  offset: number,
): number {
  let low = 0;
  let high = ranges.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (ranges[middle].endOffset <= offset) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
}

function nextNewline(text: string, from: number): number {
  const index = text.indexOf("\n", from);
  return index === -1 ? text.length : index;
}

// backtick の列ごとに、同じ長さの次の列を引く。列は先頭から順に引くので、長さごとの
// 位置は前にしか進まず、引く処理の合計も入力長に線形。
class CodeSpanClosers {
  private readonly runs: Array<{ length: number; start: number }> = [];
  private readonly runsByLength = new Map<
    number,
    { cursor: number; indexes: number[] }
  >();
  private nextRun = 0;

  constructor(text: string) {
    let index = 0;
    while (index < text.length) {
      if (text[index] !== "`") {
        index += 1;
        continue;
      }
      const start = index;
      while (text[index] === "`") {
        index += 1;
      }
      const length = index - start;
      const sameLength = this.runsByLength.get(length) ?? {
        cursor: 0,
        indexes: [],
      };
      sameLength.indexes.push(this.runs.length);
      this.runsByLength.set(length, sameLength);
      this.runs.push({ length, start });
    }
  }

  closerForRunAt(start: number): {
    closer: number | undefined;
    runLength: number;
  } {
    while (this.runs[this.nextRun].start < start) {
      this.nextRun += 1;
    }
    const run = this.nextRun;
    const runLength = this.runs[run].length;
    const sameLength = this.runsByLength.get(runLength);
    if (!sameLength) {
      return { closer: undefined, runLength };
    }
    while (
      sameLength.cursor < sameLength.indexes.length &&
      sameLength.indexes[sameLength.cursor] <= run
    ) {
      sameLength.cursor += 1;
    }
    const closer = sameLength.indexes[sameLength.cursor];
    return {
      closer: closer === undefined ? undefined : this.runs[closer].start,
      runLength,
    };
  }
}

function htmlTagEnd(text: string, start: number): number | undefined {
  let index = start + 1;
  if (text[index] === "/") {
    index += 1;
  }
  const nameStart = index;
  while (isAsciiAlphanumeric(text[index])) {
    index += 1;
  }
  if (!htmlElementNames.has(text.slice(nameStart, index).toLowerCase())) {
    return undefined;
  }
  for (;;) {
    const spacedFrom = index;
    index = skipSpaces(text, index);
    const char = text[index];
    if (char === ">") {
      return index + 1;
    }
    if (char === "/" && text[index + 1] === ">") {
      return index + 2;
    }
    if (index === spacedFrom || !isAttributeNameStart(char)) {
      return undefined;
    }
    index += 1;
    while (isAttributeNameChar(text[index])) {
      index += 1;
    }
    const valueStart = skipSpaces(text, index);
    if (text[valueStart] === "=") {
      const valueEnd = attributeValueEnd(
        text,
        skipSpaces(text, valueStart + 1),
      );
      if (valueEnd === undefined) {
        return undefined;
      }
      index = valueEnd;
    }
  }
}

function attributeValueEnd(text: string, start: number): number | undefined {
  const quote = text[start];
  if (quote === '"' || quote === "'") {
    for (let index = start + 1; index < text.length; index += 1) {
      if (text[index] === quote) {
        return index + 1;
      }
      if (text[index] === "<") {
        return undefined;
      }
    }
    return undefined;
  }
  let index = start;
  while (index < text.length && !/[ \t\n\f\r"'=<>`]/.test(text[index])) {
    index += 1;
  }
  return index > start ? index : undefined;
}

function skipSpaces(text: string, start: number): number {
  let index = start;
  while (index < text.length && /[ \t\n\f\r]/.test(text[index])) {
    index += 1;
  }
  return index;
}

function isAsciiAlphanumeric(char: string | undefined): boolean {
  return char !== undefined && /[A-Za-z0-9]/.test(char);
}

function isAttributeNameStart(char: string | undefined): boolean {
  return char !== undefined && /[A-Za-z_:@]/.test(char);
}

function isAttributeNameChar(char: string | undefined): boolean {
  return char !== undefined && /[-A-Za-z0-9_:.@]/.test(char);
}

export function removeEmoji(text: string): string {
  return text.replace(emojiPattern, " ");
}
