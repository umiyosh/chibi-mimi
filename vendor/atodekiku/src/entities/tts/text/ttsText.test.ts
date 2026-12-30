import { describe, expect, it } from "vitest";
import speakableMarkdownImages from "../../../../contracts/speakable-markdown-images.json";
import {
  getSpeakableArticleChunkText,
  getSpeakableChunkText,
  hasSpeakableArticleChunkText,
  hasSpeakableChunkText,
  irodoriTtsAlphabetKanaTextPreprocessorVersion,
  normalizeAlphabetAcronymsForLocalTts,
  prepareTextForIrodoriTts,
} from "./ttsText";

describe("getSpeakableChunkText", () => {
  it("keeps Markdown link labels while removing the URL target", () => {
    expect(
      getSpeakableChunkText(
        "詳しくは [公式サイト](https://example.com/docs) を見てください。",
      ),
    ).toBe("詳しくは 公式サイト を見てください。");
  });

  it("removes bare http and https URLs without swallowing trailing punctuation", () => {
    expect(
      getSpeakableChunkText(
        "資料は https://example.com/docs、補足は http://example.org/path?x=1.",
      ),
    ).toBe("資料は、補足は.");
  });

  it("removes lightweight Markdown decorations from imported articles", () => {
    expect(
      getSpeakableChunkText(
        [
          "## 抽出方針",
          "**重要な段落**と*補足*です。",
          "- `inline_code` は記号なしで読みます。",
          "> 引用文です。",
        ].join("\n"),
      ),
    ).toBe(
      [
        "抽出方針",
        "重要な段落と補足です。",
        "inline_code は記号なしで読みます。",
        "引用文です。",
      ].join("\n"),
    );
  });

  it("removes Markdown images from speech text", () => {
    expect(
      getSpeakableChunkText(
        "本文です。\n\n![読み上げない代替文](https://example.com/images/hero.png)\n\n続きです。",
      ),
    ).toBe("本文です。\n\n続きです。");
    expect(
      hasSpeakableChunkText(
        "![読み上げない代替文](https://example.com/images/hero.png)",
      ),
    ).toBe(false);
    expect(
      getSpeakableChunkText(
        "本文です。\n\n[![読み上げない代替文](https://example.com/images/hero.png)](https://example.com/images/hero.png)\n\n続きです。",
      ),
    ).toBe("本文です。\n\n続きです。");
    expect(
      hasSpeakableChunkText(
        "![](atodekiku-asset://article/article-1/image.jpeg)",
      ),
    ).toBe(false);
  });

  it("removes fenced code blocks from speech text", () => {
    expect(
      getSpeakableChunkText(
        [
          "前段です。",
          "",
          "```ts",
          "const message = '**読み上げない**';",
          "console.log(message);",
          "```",
          "",
          "後段です。",
        ].join("\n"),
      ),
    ).toBe("前段です。\n\n後段です。");
    expect(
      hasSpeakableChunkText(
        [
          "```make",
          ".DEFAULT_GOAL := help",
          "help:",
          "\t@echo docs",
          "```",
        ].join("\n"),
      ),
    ).toBe(false);
  });

  it("treats URL-only chunks as not speakable", () => {
    expect(hasSpeakableChunkText("https://example.com/docs。")).toBe(false);
    expect(getSpeakableChunkText("https://example.com/docs。")).toBe("。");
  });
});

describe("getSpeakableArticleChunkText", () => {
  it.each(speakableMarkdownImages.cases)(
    "keeps Markdown image speech parity for $name",
    ({ body, chunkText, expected }) => {
      const startOffset = body.indexOf(chunkText);

      expect(startOffset).toBeGreaterThanOrEqual(0);
      expect(
        getSpeakableArticleChunkText(body, {
          endOffset: startOffset + chunkText.length,
          startOffset,
          text: chunkText,
        }),
      ).toBe(expected);
    },
  );

  it("removes positioned HTTP image-only chunks from speech text", () => {
    const image = "![](https://i.gzn.jp/img/2026/07/14/ai-left-work/001_m.jpg)";

    expect(
      getSpeakableArticleChunkText(image, {
        endOffset: image.length,
        startOffset: 0,
        text: image,
      }),
    ).toBe("");
    expect(
      hasSpeakableArticleChunkText(image, {
        endOffset: image.length,
        startOffset: 0,
        text: image,
      }),
    ).toBe(false);
  });

  it("removes chunk text that sits inside an article-level fenced code block", () => {
    const body = [
      "前段です。",
      "",
      "```make",
      ".DEFAULT_GOAL := help",
      "help:",
      "\t@echo docs",
      "",
      "docker-up: ## Docker環境の構築",
      '\t@echo "docker compose up -d"',
      "```",
      "",
      "後段です。",
    ].join("\n");
    const startOffset = body.indexOf("docker-up:");
    const text = [
      "docker-up: ## Docker環境の構築",
      '\t@echo "docker compose up -d"',
    ].join("\n");

    expect(
      getSpeakableArticleChunkText(body, {
        endOffset: startOffset + text.length,
        startOffset,
        text,
      }),
    ).toBe("");
    expect(
      hasSpeakableArticleChunkText(body, {
        endOffset: startOffset + text.length,
        startOffset,
        text,
      }),
    ).toBe(false);
  });

  it("keeps article-level Markdown link labels while removing split URL targets", () => {
    const link =
      "[制約サービスレベル目標（SLO）](https://refactoringenglish.com/excerpts/write-an-effective-design-doc/#glossary)";
    const body = `前段です。${link}を参照します。`;
    const labelStart = body.indexOf("制約サービス");
    const targetStart = body.indexOf("https://");
    const targetEnd = body.indexOf(")", targetStart);

    expect(
      getSpeakableArticleChunkText(body, {
        endOffset: targetEnd,
        startOffset: targetStart,
        text: body.slice(targetStart, targetEnd),
      }),
    ).toBe("");
    expect(
      getSpeakableArticleChunkText(body, {
        endOffset: targetStart + 12,
        startOffset: labelStart,
        text: body.slice(labelStart, targetStart + 12),
      }),
    ).toBe("制約サービスレベル目標（SLO）");
  });
});

describe("normalizeAlphabetAcronymsForLocalTts", () => {
  it("spells out short alphabet acronyms for local TTS input", () => {
    expect(
      normalizeAlphabetAcronymsForLocalTts("AI API CSS HTTP iOS GPT"),
    ).toBe(
      "エーアイ エーピーアイ シーエスエス エイチティーティーピー アイオーエス ジーピーティー。",
    );
  });

  it("leaves common lowercase words as words", () => {
    expect(normalizeAlphabetAcronymsForLocalTts("the and api")).toBe(
      "the and api",
    );
  });

  it("adds a sentence boundary after trailing alphabet acronyms", () => {
    expect(
      normalizeAlphabetAcronymsForLocalTts(
        "適応のリズムが置き去りにされる現象です AI",
      ),
    ).toBe("適応のリズムが置き去りにされる現象です エーアイ。");
    expect(normalizeAlphabetAcronymsForLocalTts("AI")).toBe("エーアイ");
    expect(normalizeAlphabetAcronymsForLocalTts("AI時代")).toBe("エーアイ時代");
  });
});

describe("prepareTextForIrodoriTts", () => {
  it("normalizes local TTS text without prefixing the leading filler", () => {
    expect(prepareTextForIrodoriTts("【AI】 API と GPT")).toBe(
      "エーアイ】 エーピーアイ と ジーピーティー。",
    );
    expect(prepareTextForIrodoriTts("Kubernetesを使用する。")).toBe(
      "Kubernetesを使用する。",
    );
    expect(prepareTextForIrodoriTts("「オペレーター」は避ける。")).toBe(
      "オペレーター」は避ける。",
    );
  });

  it("normalizes file references into local TTS-friendly speech text", () => {
    expect(
      prepareTextForIrodoriTts(
        "CLAUDE.md と .claude/rules/voice.md と src-tauri/src/tts.rs",
      ),
    ).toBe(
      "シーエルエーユーディーイー エムディー ファイル と ドット claude の rules の voice エムディー ファイル と エスアールシー tauri の エスアールシー の ティーティーエス アールエス ファイル",
    );
  });

  it("reads slash-separated file references as a conjunction", () => {
    expect(
      prepareTextForIrodoriTts(
        "剪定の対象は、CLAUDE.md / AGENTS.md と skill も含みます。",
      ),
    ).toBe(
      "剪定の対象は、シーエルエーユーディーイー エムディー ファイル と エージーイーエヌティーエス エムディー ファイル と skill も含みます。",
    );
  });
});

describe("TTS preprocessor versions", () => {
  it("exposes stable preprocessor version identifiers", () => {
    expect(irodoriTtsAlphabetKanaTextPreprocessorVersion()).toBe(
      "irodori-tts-text-preprocessor:2-skip-fenced-code",
    );
  });
});

describe("file extension readings", () => {
  it("reads every supported source-file extension in spoken Japanese", () => {
    const cases: ReadonlyArray<readonly [string, string]> = [
      ["dir/file.rs", "アールエス"],
      ["dir/file.tsx", "ティーエスエックス"],
      ["dir/file.js", "ジェイエス"],
      ["dir/file.jsx", "ジェイエスエックス"],
      ["dir/file.json", "ジェイソン"],
      ["dir/file.yaml", "ワイエーエムエル"],
      ["dir/file.yml", "ワイエーエムエル"],
      ["dir/file.toml", "トムル"],
      ["dir/file.txt", "テキスト"],
      ["dir/file.py", "パイ"],
      ["dir/file.go", "ゴー"],
      ["dir/file.swift", "スウィフト"],
      ["dir/file.kt", "ケーティー"],
      ["dir/file.java", "ジャバ"],
      ["dir/file.rb", "アールビー"],
      ["dir/file.sh", "シェル"],
      ["dir/file.zsh", "ゼットシェル"],
      ["dir/file.sql", "エスキューエル"],
      ["dir/file.css", "シーエスエス"],
      ["dir/file.html", "エイチティーエムエル"],
    ];
    for (const [path, reading] of cases) {
      expect(prepareTextForIrodoriTts(`対象は ${path} です。`)).toContain(
        reading,
      );
    }
  });

  it("does not append an extension reading for unknown extensions", () => {
    expect(prepareTextForIrodoriTts("対象は dir/archive.zip です。")).toBe(
      "対象は ディーアイアール の archive.zip です。",
    );
  });
});

describe("getSpeakableChunkText Markdown link edge cases", () => {
  it("keeps text untouched when an opening bracket has no link target", () => {
    expect(getSpeakableChunkText("未完成の [リンク だけです。")).toBe(
      "未完成の [リンク だけです。",
    );
  });

  it("keeps text untouched when the link target is never closed", () => {
    expect(getSpeakableChunkText("壊れた [ラベル](relative-path")).toBe(
      "壊れた [ラベル](relative-path",
    );
  });

  it("preserves non-http Markdown links such as relative or anchor targets", () => {
    expect(
      getSpeakableChunkText(
        "詳しくは [節](#section) と [画像](./a.png) を参照。",
      ),
    ).toBe("詳しくは [節](#section) と [画像](./a.png) を参照。");
  });
});
