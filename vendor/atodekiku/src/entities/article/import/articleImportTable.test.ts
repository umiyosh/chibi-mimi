// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { extractReadableArticle } from "./articleImport";
import { tableToMarkdown } from "./articleImportTable";

describe("tableToMarkdown", () => {
  it("converts a thead/tbody table into a GFM pipe table", () => {
    const markdown = convert(`
      <table>
        <thead><tr><th>列1</th><th>列2</th><th>列3</th></tr></thead>
        <tbody>
          <tr><td>A</td><td>B</td><td>C</td></tr>
          <tr><td>D</td><td>E</td><td>F</td></tr>
        </tbody>
      </table>`);

    expect(markdown).toBe(
      [
        "| 列1 | 列2 | 列3 |",
        "| --- | --- | --- |",
        "| A | B | C |",
        "| D | E | F |",
      ].join("\n"),
    );
  });

  it("keeps column alignment from style and align attributes", () => {
    const markdown = convert(`
      <table>
        <thead><tr>
          <th style="text-align:left">左</th>
          <th style="text-align:center">中</th>
          <th align="right">右</th>
          <th>既定</th>
        </tr></thead>
        <tbody><tr><td>a</td><td>b</td><td>c</td><td>d</td></tr></tbody>
      </table>`);

    expect(markdown.split("\n")[1]).toBe("| :--- | :---: | ---: | --- |");
  });

  it("treats the first row as the header when there is no thead", () => {
    const markdown = convert(`
      <table>
        <tr><th>見出し</th><th>値</th></tr>
        <tr><td>A</td><td>1</td></tr>
      </table>`);

    expect(markdown).toBe(
      ["| 見出し | 値 |", "| --- | --- |", "| A | 1 |"].join("\n"),
    );
  });

  it("pads short rows so the header and delimiter cell counts always match", () => {
    const markdown = convert(`
      <table>
        <thead><tr><th>H1</th><th>H2</th></tr></thead>
        <tbody>
          <tr><td>only</td></tr>
          <tr><td>a</td><td>b</td><td>extra</td></tr>
        </tbody>
      </table>`);

    const lines = markdown.split("\n");
    expect(lines[0]).toBe("| H1 | H2 |  |");
    expect(lines[1]).toBe("| --- | --- | --- |");
    expect(lines[2]).toBe("| only |  |  |");
    expect(lines[3]).toBe("| a | b | extra |");
  });

  it("escapes pipes inside cell text", () => {
    const markdown = convert(`
      <table>
        <thead><tr><th>記号</th></tr></thead>
        <tbody><tr><td>a | b</td></tr></tbody>
      </table>`);

    expect(markdown.split("\n")[2]).toBe("| a \\| b |");
  });

  it("ignores caption and colgroup while including tfoot rows", () => {
    const markdown = convert(`
      <table>
        <caption>説明</caption>
        <colgroup><col /><col /></colgroup>
        <thead><tr><th>H1</th><th>H2</th></tr></thead>
        <tbody><tr><td>a</td><td>b</td></tr></tbody>
        <tfoot><tr><td>合計</td><td>3</td></tr></tfoot>
      </table>`);

    expect(markdown).toBe(
      ["| H1 | H2 |", "| --- | --- |", "| a | b |", "| 合計 | 3 |"].join("\n"),
    );
    expect(markdown).not.toContain("説明");
  });

  it("does not absorb rows from a nested table", () => {
    const markdown = convert(`
      <table>
        <thead><tr><th>外</th></tr></thead>
        <tbody><tr><td>
          <table><tbody><tr><td>内側</td></tr></tbody></table>
        </td></tr></tbody>
      </table>`);

    expect(markdown.split("\n")).toHaveLength(3);
    expect(markdown.split("\n")[0]).toBe("| 外 |");
  });

  it("drops a table that has no rows", () => {
    expect(convert("<table><caption>空</caption></table>")).toBe("");
  });
});

describe("extractReadableArticle with an HTML table", () => {
  it("keeps the rendered table of an imported page as a Markdown table", () => {
    const filler = "これは本文の説明文です。".repeat(12);
    const html = `<!doctype html><html><body><article>
      <h1>Markdownテーブルを簡単に作る方法</h1>
      <p>${filler}</p>
      <h3>基本構文</h3>
      <pre><code>| 列1 | 列2 |
|-----|-----|
| A   | B   |</code></pre>
      <p><strong>表示結果：</strong></p>
      <table>
        <thead><tr><th>列1</th><th>列2</th><th>列3</th></tr></thead>
        <tbody>
          <tr><td>A</td><td>B</td><td>C</td></tr>
          <tr><td>D</td><td>E</td><td>F</td></tr>
        </tbody>
      </table>
      <h3>アライメント（配置）</h3>
      <p>${filler}</p>
    </article></body></html>`;

    const article = extractReadableArticle({
      html,
      sourceUrl: "https://qiita.com/example/items/abc",
    });

    // 「表示結果：」の直後に表が入り、次の見出しに飛ばない。
    expect(article.body).toContain(
      [
        "**表示結果：**",
        "",
        "| 列1 | 列2 | 列3 |",
        "| --- | --- | --- |",
        "| A | B | C |",
        "| D | E | F |",
      ].join("\n"),
    );
    // コードブロックのソース例は従来どおり残る。
    expect(article.body).toContain("```");
  });

  // Readability は style / align を落とすため、取り込み前に data 属性へ退避している。
  it("keeps column alignment through Readability", () => {
    const filler = "アライメントを確認するための本文です。".repeat(10);
    const html = `<!doctype html><html><body><article>
      <h1>アライメント</h1>
      <p>${filler}</p>
      <table>
        <thead><tr>
          <th style="text-align:left">左</th>
          <th style="text-align:center">中</th>
          <th align="right">右</th>
        </tr></thead>
        <tbody><tr><td>a</td><td>b</td><td>c</td></tr></tbody>
      </table>
      <p>${filler}</p>
    </article></body></html>`;

    const article = extractReadableArticle({
      html,
      sourceUrl: "https://example.com/posts/2",
    });

    expect(article.body).toContain("| :--- | :---: | ---: |");
  });

  it("keeps inline markup and links inside imported table cells", () => {
    const filler = "セル内の装飾を確認するための本文です。".repeat(10);
    const html = `<!doctype html><html><body><article>
      <h1>セル装飾</h1>
      <p>${filler}</p>
      <table>
        <thead><tr><th>項目</th><th>参照</th></tr></thead>
        <tbody><tr>
          <td><strong>強調</strong>と<code>code</code></td>
          <td><a href="/docs">ドキュメント</a></td>
        </tr></tbody>
      </table>
      <p>${filler}</p>
    </article></body></html>`;

    const article = extractReadableArticle({
      html,
      sourceUrl: "https://example.com/posts/1",
    });

    expect(article.body).toContain(
      "| **強調**と`code` | [ドキュメント](https://example.com/docs) |",
    );
  });
});

function convert(tableHtml: string): string {
  const document = new DOMParser().parseFromString(tableHtml, "text/html");
  const table = document.querySelector("table");
  if (!table) {
    throw new Error("fixture has no table");
  }

  return tableToMarkdown(table, (cell) =>
    (cell.textContent ?? "").replace(/\s+/g, " ").trim(),
  );
}
