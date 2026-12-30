// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { extractReadableArticle } from "./articleImport";

describe("extractReadableArticle", () => {
  it("extracts a readable article with metadata using Mozilla Readability", () => {
    const html = `
      <!doctype html>
      <html lang="ja">
        <head>
          <title>余計なサイト名 | Example Blog</title>
          <meta property="og:site_name" content="Example Blog" />
          <meta name="description" content="本文抽出の説明です。" />
        </head>
        <body>
          <nav>Home / Ads / Related</nav>
          <article>
            <h1>Readability.js で本文抽出する</h1>
            <h2>抽出方針</h2>
            <p><strong>最初の段落</strong>です。読み上げ対象として残ります。</p>
            <figure>
              <img src="/images/hero.png" alt="記事中の図">
              <figcaption>図の説明です。</figcaption>
            </figure>
            <p><em>二つ目の段落</em>です。<a href="/docs">公式ドキュメント</a>も保持します。</p>
            <ul>
              <li>箇条書きの一つ目です。</li>
              <li><code>inline_code</code> はインライン装飾として残します。</li>
            </ul>
            <blockquote>引用文です。</blockquote>
          </article>
          <footer>不要なフッター</footer>
        </body>
      </html>
    `;

    const article = extractReadableArticle({
      html,
      sourceUrl: "https://example.com/posts/readability",
    });

    expect(article.title).toBe("Readability.js で本文抽出する");
    expect(article.body).toBe(
      [
        "## 抽出方針",
        "**最初の段落**です。読み上げ対象として残ります。",
        "![記事中の図](https://example.com/images/hero.png)\n\n*図の説明です。*",
        "*二つ目の段落*です。[公式ドキュメント](https://example.com/docs)も保持します。",
        "- 箇条書きの一つ目です。\n- `inline_code` はインライン装飾として残します。",
        "> 引用文です。",
      ].join("\n\n"),
    );
    expect(article.excerpt).toBe("本文抽出の説明です。");
    expect(article.siteName).toBe("Example Blog");
    expect(article.sourceUrl).toBe("https://example.com/posts/readability");
  });
});

describe("extractReadableArticle list import", () => {
  it("preserves nested list indentation when importing article outlines", () => {
    const html = `
      <!doctype html>
      <html lang="ja">
        <body>
          <article>
            <h1>ブラウザ拡張機能のセキュリティ</h1>
            <p>この記事ではブラウザ拡張機能の仕組みとセキュリティリスクを説明します。</p>
            <h2>目次</h2>
            <ul>
              <li>はじめに</li>
              <li>ブラウザ拡張機能の仕組みと全体像
                <ul>
                  <li>ブラウザ拡張機能はどのように動くのか</li>
                  <li>拡張機能の主な構成要素</li>
                </ul>
              </li>
              <li>ブラウザ拡張機能におけるセキュリティリスク
                <ul>
                  <li>リスク1: 過剰な権限
                    <ul>
                      <li>対策: 権限とアクセス範囲を必要最小限にする</li>
                    </ul>
                  </li>
                  <li>リスク2: Content ScriptにおけるXSS</li>
                </ul>
              </li>
            </ul>
            <p>対策のまとめとして、信頼できない値の扱いを明確にします。</p>
          </article>
        </body>
      </html>
    `;

    const article = extractReadableArticle({
      html,
      sourceUrl: "https://example.com/browser-extension-security",
    });

    expect(article.body).toContain(
      [
        "- はじめに",
        "- ブラウザ拡張機能の仕組みと全体像",
        "  - ブラウザ拡張機能はどのように動くのか",
        "  - 拡張機能の主な構成要素",
        "- ブラウザ拡張機能におけるセキュリティリスク",
        "  - リスク1: 過剰な権限",
        "    - 対策: 権限とアクセス範囲を必要最小限にする",
        "  - リスク2: Content ScriptにおけるXSS",
      ].join("\n"),
    );
    expect(article.body).not.toContain(
      "- ブラウザ拡張機能の仕組みと全体像 ブラウザ拡張機能はどのように動くのか",
    );
  });
});

describe("extractReadableArticle fallback and media import", () => {
  it("uses the existing fallback when the page has no extractable title", () => {
    const article = extractReadableArticle({
      html: `
        <!doctype html>
        <html lang="ja">
          <body>
            <article>
              <p>タイトル要素がないページでも、本文が十分にあればURLから記事として取り込めます。</p>
              <p>見出しもdocument titleもない場合は、既存のフォールバックタイトルを使用します。</p>
            </article>
          </body>
        </html>
      `,
      sourceUrl: "https://example.com/titleless",
    });

    expect(article.title).toBe("無題の記事");
  });

  it("rejects pages that do not contain enough article text", () => {
    expect(() =>
      extractReadableArticle({
        html: "<html><body><nav>menu</nav><button>click</button></body></html>",
        sourceUrl: "https://example.com/menu",
      }),
    ).toThrow("本文を抽出できませんでした。");
  });

  it("extracts visible text from Scrapbox-like line markup", () => {
    const html = `
      <!doctype html>
      <html lang="ja">
        <head>
          <title>Chrome 拡張のURL追加が保存されない - Scrapbox</title>
          <meta property="og:site_name" content="Scrapbox" />
        </head>
        <body>
          <nav>Scrapbox menu</nav>
          <div class="page">
            <h1>Chrome 拡張のURL追加が保存されない</h1>
            <div class="line"><span class="text">Chrome 拡張から deep link は届き、fetch_url_html は成功しています。</span></div>
            <div class="line"><span class="text">しかし Readability が記事本文を見つけられない場合でも、見えている本文は保存したいです。</span></div>
            <div class="line"><span class="text">Scrapbox のようなページは article 要素ではなく行単位の div に本文が入ります。</span></div>
          </div>
          <footer>footer links</footer>
        </body>
      </html>
    `;

    const article = extractReadableArticle({
      html,
      sourceUrl: "https://scrapbox.io/example/chrome-import",
    });

    expect(article.title).toBe("Chrome 拡張のURL追加が保存されない");
    expect(article.siteName).toBe("Scrapbox");
    expect(article.body).toBe(
      [
        "Chrome 拡張から deep link は届き、fetch_url_html は成功しています。",
        "しかし Readability が記事本文を見つけられない場合でも、見えている本文は保存したいです。",
        "Scrapbox のようなページは article 要素ではなく行単位の div に本文が入ります。",
      ].join("\n\n"),
    );
  });

  it("does not wrap linked images in an extra Markdown link", () => {
    const html = `
      <!doctype html>
      <html lang="ja">
        <body>
          <article>
            <h1>リンク画像の記事</h1>
            <p>本文の前です。十分な長さの本文として保存できます。</p>
            <p><a href="/images/hero.png"><img src="/images/hero.png" alt="記事中の図"></a></p>
            <p>本文の後です。画像リンクの括弧は表示しません。</p>
          </article>
        </body>
      </html>
    `;

    const article = extractReadableArticle({
      html,
      sourceUrl: "https://example.com/posts/linked-image",
    });

    expect(article.body).toContain(
      "![記事中の図](https://example.com/images/hero.png)",
    );
    expect(article.body).not.toContain(
      "[![記事中の図](https://example.com/images/hero.png)]",
    );
  });
});
