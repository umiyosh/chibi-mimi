import {
  findMarkdownTableDelimiterRowRanges,
  removeMarkdownTableDelimiterRows,
  removeMarkdownTablePipes,
} from "./markdownTableText";
import {
  blankHtmlTags,
  blankHtmlTagsInArticleChunk,
  removeEmoji,
} from "./speechMarkup";

const bareHttpUrlPattern = /https?:\/\/[A-Za-z0-9._~:/?#@!$&'*+,;=%-]+/g;
const trailingUrlPunctuationPattern = /[.,!?;:、。！？；：]+$/;
const localTtsLeadingPunctuationPattern =
  /^[\s•・\-*+>_`()[\]{}（）［］｛｝【】"'“”‘’「」『』]+/;
const localTtsFileReferenceCorePattern = String.raw`(?:\.?[A-Za-z0-9_-]+\/)+(?:\.?[A-Za-z0-9_-]+)(?:\.[A-Za-z0-9]+)?|\.?[A-Za-z0-9_-]+\.(?:md|rs|ts|tsx|js|jsx|json|ya?ml|toml|txt|py|go|swift|kt|java|rb|sh|zsh|sql|css|html)`;
const localTtsFileReferenceBoundaryPattern = String.raw`$|[\s、。,.!?！？）)」』】]`;
const localTtsFileReferencePattern = new RegExp(
  `(^|[\\s、。,.!?！？；：;:（(「『【])(${localTtsFileReferenceCorePattern})(?=${localTtsFileReferenceBoundaryPattern})`,
  "gi",
);
const localTtsFileReferenceConnectorPattern = new RegExp(
  `(${localTtsFileReferenceCorePattern})[ \\t]+/[ \\t]+(${localTtsFileReferenceCorePattern})(?=${localTtsFileReferenceBoundaryPattern})`,
  "gi",
);
const speechContentPattern =
  /[^\s.,!?;:、。！？；：()[\]{}<>「」『』【】"'`*_~-]/;
const markdownImagePattern =
  /\[!\[[^\]\n]*\]\([^)\n]+\)\]\([^)\n]+\)|!\[[^\]\n]*\]\([^)\n]+\)/g;
const asciiWordPattern = /\b[A-Za-z][A-Za-z0-9]*\b/g;
const terminalAsciiTokenPattern = /[A-Za-z0-9]+$/;
const irodoriTtsAlphabetKanaPreprocessorVersion =
  "irodori-tts-text-preprocessor:2-skip-fenced-code";
const supertonicTtsAlphabetKanaPreprocessorVersion =
  "supertonic-tts-text-preprocessor:1-skip-fenced-code";

type SourceRange = {
  endOffset?: number;
  startOffset?: number;
  text: string;
};

type SourceRemovalRange = {
  endOffset: number;
  startOffset: number;
};

const asciiLetterReadings: Record<string, string> = {
  A: "エー",
  B: "ビー",
  C: "シー",
  D: "ディー",
  E: "イー",
  F: "エフ",
  G: "ジー",
  H: "エイチ",
  I: "アイ",
  J: "ジェー",
  K: "ケー",
  L: "エル",
  M: "エム",
  N: "エヌ",
  O: "オー",
  P: "ピー",
  Q: "キュー",
  R: "アール",
  S: "エス",
  T: "ティー",
  U: "ユー",
  V: "ブイ",
  W: "ダブリュー",
  X: "エックス",
  Y: "ワイ",
  Z: "ゼット",
};

const knownMixedCaseAcronymReadings: Record<string, string> = {
  iOS: "アイオーエス",
};

const localTtsExtensionReadings: Record<string, string> = {
  md: "エムディー",
  rs: "アールエス",
  ts: "ティーエス",
  tsx: "ティーエスエックス",
  js: "ジェイエス",
  jsx: "ジェイエスエックス",
  json: "ジェイソン",
  yaml: "ワイエーエムエル",
  yml: "ワイエーエムエル",
  toml: "トムル",
  txt: "テキスト",
  py: "パイ",
  go: "ゴー",
  swift: "スウィフト",
  kt: "ケーティー",
  java: "ジャバ",
  rb: "アールビー",
  sh: "シェル",
  zsh: "ゼットシェル",
  sql: "エスキューエル",
  css: "シーエスエス",
  html: "エイチティーエムエル",
};

export function getSpeakableChunkText(text: string): string {
  const withoutFencedCodeBlocks = removeMarkdownFencedCodeBlocks(text);
  const withoutMarkdownImages = removeMarkdownImages(withoutFencedCodeBlocks);
  const withoutMarkdownUrls = replaceMarkdownHttpLinksWithLabels(
    withoutMarkdownImages,
  );
  const withoutMarkdownDecoration =
    removeSpeakableMarkdownDecoration(withoutMarkdownUrls);
  // table の処理は decoration 除去より後に置く。pipe を先に空白へ変えると
  // `| - | x |` のセルが list marker と誤認されて中身ごと落ちる。
  const withoutTableDelimiterRows = removeMarkdownTableDelimiterRows(
    withoutMarkdownDecoration,
  );
  const withoutTablePipes = removeMarkdownTablePipes(withoutTableDelimiterRows);
  const withoutBareUrls = withoutTablePipes.replace(
    bareHttpUrlPattern,
    (match) => stripTrailingUrlPunctuation(match),
  );
  return normalizeSpeechWhitespace(withoutBareUrls);
}

export function getSpeakableArticleChunkText(
  body: string,
  chunk: SourceRange,
): string {
  if (
    typeof chunk.startOffset !== "number" ||
    typeof chunk.endOffset !== "number"
  ) {
    return getSpeakableChunkText(chunk.text);
  }

  const positionedChunk = {
    endOffset: chunk.endOffset,
    startOffset: chunk.startOffset,
    text: chunk.text,
  };
  return getSpeakableChunkText(
    removeSourceRangesFromChunkText(
      positionedChunk,
      mergeSourceRemovalRanges([
        ...findMarkdownFencedCodeBlockRanges(body),
        ...findMarkdownImageRanges(body),
        ...findMarkdownHttpLinkSyntaxRanges(body),
        ...findMarkdownTableDelimiterRowRanges(body),
      ]),
    ),
  );
}

export function hasSpeakableArticleChunkText(
  body: string,
  chunk: SourceRange,
): boolean {
  const text = blankHtmlTagsInArticleChunk(body, chunk);
  return hasSpeechContent(
    getSpeakableArticleChunkText(body, { ...chunk, text }),
  );
}

function removeMarkdownImages(text: string): string {
  return text.replace(markdownImagePattern, "");
}

function findMarkdownImageRanges(text: string): SourceRemovalRange[] {
  const ranges: SourceRemovalRange[] = [];
  for (const match of text.matchAll(markdownImagePattern)) {
    if (match.index === undefined) {
      continue;
    }
    ranges.push({
      startOffset: match.index,
      endOffset: match.index + match[0].length,
    });
  }
  return ranges;
}

function removeMarkdownFencedCodeBlocks(text: string): string {
  return text.replace(
    /(^|\n)[ \t]{0,3}(```+|~~~+)[^\n]*(?:\n[\s\S]*?(?:\n[ \t]{0,3}\2[ \t]*(?=\n|$)|$))?/g,
    "$1",
  );
}

function findMarkdownFencedCodeBlockRanges(text: string): SourceRemovalRange[] {
  const pattern =
    /(^|\n)[ \t]{0,3}(```+|~~~+)[^\n]*(?:\n[\s\S]*?(?:\n[ \t]{0,3}\2[ \t]*(?=\n|$)|$))?/g;
  const ranges: SourceRemovalRange[] = [];
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    const leadingBoundary = match[1] ?? "";
    ranges.push({
      startOffset: match.index + leadingBoundary.length,
      endOffset: match.index + match[0].length,
    });
  }

  return ranges;
}

function findMarkdownHttpLinkSyntaxRanges(text: string): SourceRemovalRange[] {
  const ranges: SourceRemovalRange[] = [];
  let cursor = 0;

  while (cursor < text.length) {
    const linkStart = text.indexOf("[", cursor);
    if (linkStart === -1) {
      break;
    }

    const labelEnd = text.indexOf("](", linkStart + 1);
    if (labelEnd === -1) {
      cursor = linkStart + 1;
      continue;
    }

    const targetStart = labelEnd + 2;
    const targetEnd = text.indexOf(")", targetStart);
    if (targetEnd === -1) {
      cursor = targetStart;
      continue;
    }

    const target = text.slice(targetStart, targetEnd);
    if (target.startsWith("http://") || target.startsWith("https://")) {
      ranges.push(
        { startOffset: linkStart, endOffset: linkStart + 1 },
        { startOffset: labelEnd, endOffset: targetEnd + 1 },
      );
    }
    cursor = targetEnd + 1;
  }

  return ranges;
}

function mergeSourceRemovalRanges(
  ranges: SourceRemovalRange[],
): SourceRemovalRange[] {
  const sorted = ranges
    .filter((range) => range.startOffset < range.endOffset)
    .sort((left, right) => left.startOffset - right.startOffset);
  const merged: SourceRemovalRange[] = [];

  for (const range of sorted) {
    const previous = merged[merged.length - 1];
    if (previous && range.startOffset <= previous.endOffset) {
      previous.endOffset = Math.max(previous.endOffset, range.endOffset);
      continue;
    }
    merged.push({ ...range });
  }

  return merged;
}

function removeSourceRangesFromChunkText(
  chunk: Required<SourceRange>,
  ranges: SourceRemovalRange[],
): string {
  let output = "";
  let cursor = chunk.startOffset;
  for (const range of ranges) {
    if (range.endOffset <= chunk.startOffset) {
      continue;
    }
    if (range.startOffset >= chunk.endOffset) {
      break;
    }

    const keptEnd = Math.max(
      cursor,
      Math.min(range.startOffset, chunk.endOffset),
    );
    output += chunk.text.slice(
      Math.max(cursor - chunk.startOffset, 0),
      keptEnd - chunk.startOffset,
    );
    cursor = Math.max(cursor, Math.min(range.endOffset, chunk.endOffset));
  }

  output += chunk.text.slice(Math.max(cursor - chunk.startOffset, 0));
  return output;
}

function removeSpeakableMarkdownDecoration(text: string): string {
  return text
    .replace(/(^|\n)[ \t]{0,3}```[^\n]*\n?/g, "$1")
    .replace(/(^|\n)[ \t]{0,3}#{1,6}[ \t]+/g, "$1")
    .replace(/(^|\n)[ \t]{0,3}>[ \t]?/g, "$1")
    .replace(/(^|\n)[ \t]{0,3}[-*+][ \t]+/g, "$1")
    .replace(/(^|\n)[ \t]{0,3}\d+[.)][ \t]+/g, "$1")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/`([^`\n]+)`/g, "$1");
}

export function hasSpeakableChunkText(text: string): boolean {
  return hasSpeechContent(getSpeakableChunkText(blankHtmlTags(text)));
}

function hasSpeechContent(speakableText: string): boolean {
  return speechContentPattern.test(removeEmoji(speakableText));
}

export function normalizeAlphabetAcronymsForLocalTts(text: string): string {
  const normalized = text.replace(asciiWordPattern, (word) => {
    const knownReading = knownMixedCaseAcronymReadings[word];
    if (knownReading) {
      return knownReading;
    }
    if (isAsciiAcronym(word)) {
      return spellOutAsciiLetters(word);
    }
    return word;
  });
  return shouldAppendTerminalAcronymBoundary(text, normalized)
    ? normalized.replace(/\s*$/, "。")
    : normalized;
}

function prepareTextForLocalTtsWithoutFiller(text: string): string {
  const withoutMarkdownDecoration =
    removeLocalTtsMarkdownLeadingDecoration(text);
  const normalizedFileReferences = normalizeFileReferencesForLocalTts(
    withoutMarkdownDecoration,
  );
  const strippedLeadingText = stripLeadingPunctuationForLocalTts(
    normalizedFileReferences,
  );
  return normalizeAlphabetAcronymsForLocalTts(strippedLeadingText);
}

export const prepareTextForIrodoriTts = prepareTextForLocalTtsWithoutFiller;
export const prepareTextForSupertonicTts = prepareTextForLocalTtsWithoutFiller;

function removeLocalTtsMarkdownLeadingDecoration(text: string): string {
  return removeSpeakableMarkdownDecoration(
    removeMarkdownFencedCodeBlocks(text),
  ).replace(/(^|\n)[ \t]{0,3}•[ \t]*/g, "$1");
}

export function irodoriTtsAlphabetKanaTextPreprocessorVersion(): string {
  return irodoriTtsAlphabetKanaPreprocessorVersion;
}

export function supertonicTtsAlphabetKanaTextPreprocessorVersion(): string {
  return supertonicTtsAlphabetKanaPreprocessorVersion;
}

function stripLeadingPunctuationForLocalTts(text: string): string {
  return normalizeSpeechWhitespace(
    text.replace(localTtsLeadingPunctuationPattern, ""),
  );
}

function normalizeFileReferencesForLocalTts(text: string): string {
  const normalizedSeparators =
    normalizeFileReferenceSeparatorsForLocalTts(text);
  return normalizedSeparators.replace(
    localTtsFileReferencePattern,
    (_match, prefix: string, fileReference: string) =>
      `${prefix}${normalizeFileReferenceForLocalTts(fileReference)}`,
  );
}

function normalizeFileReferenceSeparatorsForLocalTts(text: string): string {
  let normalized = text;
  while (true) {
    const next = normalized.replace(
      localTtsFileReferenceConnectorPattern,
      "$1 と $2",
    );
    if (next === normalized) {
      return normalized;
    }
    normalized = next;
  }
}

function normalizeFileReferenceForLocalTts(fileReference: string): string {
  const segments = fileReference.split("/").filter(Boolean);
  if (segments.length === 0) {
    return fileReference;
  }
  return segments
    .map((segment, index) =>
      normalizeFileReferenceSegmentForLocalTts(
        segment,
        index === segments.length - 1,
      ),
    )
    .join(" の ");
}

function normalizeFileReferenceSegmentForLocalTts(
  segment: string,
  isLastSegment: boolean,
): string {
  const isHidden = segment.startsWith(".");
  const visibleSegment = isHidden ? segment.slice(1) : segment;
  const extensionStart = visibleSegment.lastIndexOf(".");
  const extension =
    isLastSegment && extensionStart > 0
      ? visibleSegment.slice(extensionStart + 1).toLowerCase()
      : "";
  const extensionReading = extensionReadingForLocalTts(extension);
  const baseSegment = extensionReading
    ? visibleSegment.slice(0, extensionStart)
    : visibleSegment;
  return [
    isHidden ? "ドット" : "",
    normalizeFileReferenceBaseForLocalTts(baseSegment),
    extensionReading,
    extensionReading ? "ファイル" : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function normalizeFileReferenceBaseForLocalTts(baseSegment: string): string {
  return baseSegment
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) =>
      /^[a-z]{2,4}$/i.test(part) ? spellOutAsciiLetters(part) : part,
    )
    .join(" ");
}

function extensionReadingForLocalTts(extension: string): string {
  return localTtsExtensionReadings[extension] ?? "";
}

function stripTrailingUrlPunctuation(match: string): string {
  const punctuation = match.match(trailingUrlPunctuationPattern)?.[0] ?? "";
  return punctuation;
}

function replaceMarkdownHttpLinksWithLabels(text: string): string {
  let output = "";
  let cursor = 0;

  while (cursor < text.length) {
    const labelStart = text.indexOf("[", cursor);
    if (labelStart === -1) {
      output += text.slice(cursor);
      break;
    }

    const labelEnd = text.indexOf("](", labelStart + 1);
    if (labelEnd === -1) {
      output += text.slice(cursor);
      break;
    }

    const targetStart = labelEnd + 2;
    const targetEnd = text.indexOf(")", targetStart);
    if (targetEnd === -1) {
      output += text.slice(cursor);
      break;
    }

    const target = text.slice(targetStart, targetEnd);
    if (target.startsWith("http://") || target.startsWith("https://")) {
      output += text.slice(cursor, labelStart);
      output += text.slice(labelStart + 1, labelEnd);
      cursor = targetEnd + 1;
    } else {
      output += text.slice(cursor, labelStart + 1);
      cursor = labelStart + 1;
    }
  }

  return output;
}

function normalizeSpeechWhitespace(text: string): string {
  return text
    .replace(/[ \t]+([.,!?;:、。！？；：])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function isAsciiAcronym(word: string): boolean {
  let letterCount = 0;
  for (const char of word) {
    if (/[A-Za-z]/.test(char)) {
      if (char !== char.toUpperCase()) {
        return false;
      }
      letterCount += 1;
    } else if (!/[0-9]/.test(char)) {
      return false;
    }
  }
  return letterCount >= 2;
}

function shouldAppendTerminalAcronymBoundary(
  original: string,
  normalized: string,
): boolean {
  if (/[。.!?！？]\s*$/.test(normalized)) {
    return false;
  }
  const trimmed = original.trimEnd();
  const match = trimmed.match(terminalAsciiTokenPattern);
  if (!match || match.index === undefined || match.index === 0) {
    return false;
  }
  const token = match[0];
  if (!isAsciiAcronym(token)) {
    return false;
  }
  return isTerminalAcronymBoundary(trimmed[match.index - 1]);
}

function isTerminalAcronymBoundary(char: string): boolean {
  return /[\s、。,.!?！？；：;:（(「『【]/.test(char);
}

function spellOutAsciiLetters(word: string): string {
  return Array.from(word)
    .map((char) => asciiLetterReadings[char.toUpperCase()] ?? char)
    .join("");
}
