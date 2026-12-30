import { describe, expect, it } from "vitest";
import speakableMarkdownTables from "../../../../contracts/speakable-markdown-tables.json";
import { getSpeakableArticleChunkText, getSpeakableChunkText } from "./ttsText";

describe("speakable Markdown tables", () => {
  it.each(speakableMarkdownTables.cases)(
    "removes table syntax from chunk speech: $name",
    ({ body, chunkText, expected }) => {
      const startOffset = body.indexOf(chunkText);
      expect(startOffset).toBeGreaterThanOrEqual(0);

      const speakable = getSpeakableArticleChunkText(body, {
        endOffset: startOffset + chunkText.length,
        startOffset,
        text: chunkText,
      });

      expect(normalizeSpeech(speakable)).toBe(expected);
      expect(speakable).not.toContain("|");
    },
  );

  it("removes table syntax without body offsets", () => {
    const body = ["| 名前 | 値 |", "| --- | --- |", "| A | 1 |"].join("\n");

    expect(normalizeSpeech(getSpeakableChunkText(body))).toBe("名前 値 A 1");
  });

  it("keeps a cell that only contains a hyphen out of list-marker stripping", () => {
    const body = ["| 名前 | 値 |", "| --- | --- |", "| - | 1 |"].join("\n");

    expect(normalizeSpeech(getSpeakableChunkText(body))).toBe("名前 値 - 1");
  });

  it("keeps pipes that are not part of a table readable as separators", () => {
    expect(normalizeSpeech(getSpeakableChunkText("A|B"))).toBe("A B");
  });
});

function normalizeSpeech(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
