import { describe, expect, it } from "vitest";
import speechMarkup from "../../../../contracts/speech-markup.json";
import {
  blankHtmlTags,
  blankHtmlTagsInArticleChunk,
  findHtmlTagRanges,
  htmlElementNamesLeftOutOfSpeech,
  removeEmoji,
} from "./speechMarkup";
import { hasSpeakableArticleChunkText, hasSpeakableChunkText } from "./ttsText";

describe("emoji and HTML tags in chunk speech (#672)", () => {
  it.each(speechMarkup.cases)(
    "finds speech as the local models do: $name",
    ({ text, hasSpeech }) => {
      expect(hasSpeakableChunkText(text)).toBe(hasSpeech);
    },
  );

  it.each(speechMarkup.cases)(
    "finds speech in an article chunk as the local models do: $name",
    ({ text, hasSpeech }) => {
      const body = `前の段落です。\n\n${text}\n\n後ろの段落です。`;
      const startOffset = body.indexOf(text);

      expect(
        hasSpeakableArticleChunkText(body, {
          endOffset: startOffset + text.length,
          startOffset,
          text,
        }),
      ).toBe(hasSpeech);
    },
  );

  it("leaves out the tags of the same elements as Rust", () => {
    expect([...htmlElementNamesLeftOutOfSpeech]).toEqual(
      speechMarkup.htmlElementNames,
    );
  });

  it("blanks tags with spaces of their length and keeps those in inline code", () => {
    const text = '`<aside>` で<b>囲む</b><img src="a.png" />';

    expect(blankHtmlTags(text)).toBe(
      "`<aside>` で   囲む    " + " ".repeat('<img src="a.png" />'.length),
    );
  });

  it("keeps angle brackets that are no tag of the elements", () => {
    for (const text of [
      "x < y",
      "<名前>",
      "x<y かつ y>z",
      "<bold>",
      "A -> B",
      '<b title="閉じない>本文',
      "<b title='a<b'>",
    ]) {
      expect(blankHtmlTags(text)).toBe(text);
    }
  });

  it.each(speechMarkup.chunkCases)(
    "finds no part of a tag a chunk boundary splits: $name",
    ({ body, chunkText, hasSpeech }) => {
      const startOffset = body.indexOf(chunkText);

      expect(
        hasSpeakableArticleChunkText(body, {
          endOffset: startOffset + chunkText.length,
          startOffset,
          text: chunkText,
        }),
      ).toBe(hasSpeech);
    },
  );

  it("does not end a tag at a greater-than sign in a quoted attribute", () => {
    for (const tag of [`<img alt="値 > 0">`, `<img alt='値 > 0'>`]) {
      expect(blankHtmlTags(`${tag}説明`)).toBe(" ".repeat(tag.length) + "説明");
    }
  });

  it("keeps tags in inline code of any backtick run on its line", () => {
    for (const text of ["``<b>``", "`` a`<b>`b ``", "``x`<b>`"]) {
      expect(blankHtmlTags(text)).toBe(text);
    }
    expect(blankHtmlTags("``x<b>`")).toBe("``x   `");
    expect(blankHtmlTags("`a\n<b>`")).toBe("`a\n   `");
  });

  it("blanks the part of a body tag in a chunk and keeps the chunk's length", () => {
    const body = '前文です。<img alt="値 > 0" src="a.png">後文です。';
    const text = 'src="a.png">後文です。';
    const startOffset = body.indexOf(text);

    expect(
      blankHtmlTagsInArticleChunk(body, {
        endOffset: startOffset + text.length,
        startOffset,
        text,
      }),
    ).toBe(" ".repeat('src="a.png">'.length) + "後文です。");
  });

  it("finds tags in the chunk itself when its offsets do not fit it", () => {
    expect(
      blankHtmlTagsInArticleChunk("", {
        startOffset: 0,
        endOffset: 1,
        text: "<b>太字",
      }),
    ).toBe("   太字");
    expect(blankHtmlTagsInArticleChunk("", { text: "<b>太字" })).toBe(
      "   太字",
    );
  });

  // 後戻りする正規表現や、タグごとに inline code を全部見る照合なら入力長の 2 乗かかる入力。
  // 線形の走査ならどれも数十ミリ秒で終わる。
  it.each([
    ["inline code and tags in turn", "`x` <b> ".repeat(40_000)],
    ["unclosed double quotes", '<b title="'.repeat(40_000)],
    ["unclosed quotes of both kinds", `<b x="<b y='`.repeat(20_000)],
    ["many attributes and no end", "<b a=1 b=2 c=3 ".repeat(20_000)],
    ["unmatched backtick runs", "``x`".repeat(40_000)],
  ])("reads a large input in linear time: %s", (_name, text) => {
    const started = performance.now();
    findHtmlTagRanges(text);
    hasSpeakableArticleChunkText(text, {
      endOffset: text.length,
      startOffset: 0,
      text,
    });
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  it("removes emoji and the parts of their sequences and keeps a keycap digit", () => {
    expect(removeEmoji("👩🏽‍💻開発🇯🇵1️⃣").replace(/\s+/g, "")).toBe("開発1");
  });
});
