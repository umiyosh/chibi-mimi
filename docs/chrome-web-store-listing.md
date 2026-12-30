# Chrome ウェブストアの掲載文

開発者の画面の「ストアの掲載情報」（Store listing）タブに貼る文です。

## 項目

| 項目             | 値                                                            |
| ---------------- | ------------------------------------------------------------- |
| 名前             | `chibi-mimi`（`manifest.json` の `name` が使われる）          |
| 短い説明         | `manifest.json` の `description` が使われる。下の「短い説明」 |
| カテゴリ         | ツール（Tools）                                               |
| 言語             | 日本語                                                        |
| ホームページ URL | `https://umiyosh.github.io/chibi-mimi-site/`                  |
| サポート URL     | `https://x.com/umiyosh`                                       |

サポート URL は必須ではありません（[Additional fields](https://developer.chrome.com/docs/webstore/cws-dashboard-listing#additional-fields)）。問い合わせを受けるページなら、どんなサイトでも使えます（[Using a dedicated support site](https://developer.chrome.com/docs/webstore/support-users#using-a-dedicated-support-site)）。サポート URL を使うときは、アカウントの画面の「Item support」の表示（Visibility）を切っておきます（同じページ）。

カテゴリの「ユーザー補助機能」（Accessibility）は、障害のある人の閲覧を助けるために作った拡張のためのものです（[Best practices](https://developer.chrome.com/docs/webstore/best-practices#choose-category-well)）。chibi-mimi は記事を耳で聴く道具で、スクリーンリーダーの代わりにはなりません。そのため「ツール」にします。

## 短い説明

検索の結果にも出る文です。上限は 132 文字です。今の日本語の文のままで使えます。

> 表示中の日本語記事を、ブラウザの中だけで合成した音声でその場で読み上げます。

> Reads the Japanese article in the current tab aloud, with speech synthesized entirely in your browser.

## 詳しい説明

英語の掲載ページを別に作るには、拡張に `_locales/en` が要ります（[Localize your listing](https://developer.chrome.com/docs/webstore/cws-dashboard-listing#localize-your-listing)）。今の拡張には無いので、日本語の説明の後に英語を続けて、1 つの欄に貼ります。

```text
開いている日本語の記事を、ボタン 1 つでその場で読み上げます。

音声は、お使いの端末の中で合成します。ページの内容と URL は外部に送りません。アカウントの登録も要りません。

■ 使い方
1. 読みたい記事のタブで、ツールバーの chibi-mimi を押します。
2. 「この記事を読み上げる」を押します。
初回だけ、音声モデル（約 10 MB）を Hugging Face から取得します。2 回目からは、保存したモデルを使います。

■ できること
・記事の本文を見つけて、題名から順に読み上げます。
・声を、女性と男性の 2 つから選べます。
・読んでいる文に、記事の中で印が付きます。
・本文をクリックするか、シークバーを動かすと、その文から読み上げます。
・ポップアップを閉じても、読み上げは続きます。一時停止、再開、停止ができます。

■ 知っておいてほしいこと
・日本語の記事のための拡張です。ほかの言語の文は、正しく読めないことがあります。
・合成した音声なので、漢字や英単語を読み違えることがあります。
・ページの作りによっては、本文の一部が抜けたり、本文でない文が混ざったりします。
・Chrome ウェブストアや chrome:// のページなど、Chrome が拡張を動かさないページでは使えません。

■ 権限
・activeTab と scripting: ボタンを押したタブの記事を読み取り、読んでいる文に印を付けるため。
・offscreen: ポップアップを閉じた後も、音声を作って再生するため。
ボタンを押していないタブは読み取りません。

■ 予告のリンク
ポップアップの「AtodeKiku（準備中）の予告を見る」を押すと、同じ開発者のアプリの予告ページが新しいタブで開きます。読んでいる記事の情報は渡しません。chibi-mimi に記事を保存する機能はありません。

音声の合成には、simulacra-inc の chibi-runtime、chibi-tts、chibi-yomi（Apache License 2.0）を使っています。chibi-mimi は別の開発者が作った非公式の拡張で、simulacra-inc とは関係ありません。

--------------------

Reads the Japanese article in the current tab aloud at the press of a button.

The speech is synthesized on your device. The page's content and URL are not sent anywhere, and no account is needed.

How to use
1. Open an article and press chibi-mimi in the toolbar.
2. Press "この記事を読み上げる" (Read this article).
The first time, the extension downloads its voice model (about 10 MB) from Hugging Face. After that it uses the saved copy.

What it does
- Finds the article's body and reads it from the title on.
- Offers two voices, one female and one male.
- Marks the sentence being read in the article.
- Reads from the sentence you click, or where you move the seek bar.
- Keeps reading after the popup closes. You can pause, resume and stop.

Good to know
- It is made for Japanese articles, and its buttons are in Japanese.
- The voice is synthetic and can misread some words.
- On some pages, parts of the article may be missed, or other text may be read.
- The link "AtodeKiku（準備中）の予告を見る" opens a page about another app by the same developer, which is in preparation. Nothing about the article is passed to it. chibi-mimi itself does not save articles.

Speech synthesis uses chibi-runtime, chibi-tts and chibi-yomi by simulacra-inc (Apache License 2.0). chibi-mimi is an unofficial extension by another developer and is not affiliated with simulacra-inc.
```

## 審査の担当者への手順（Test instructions）

ログインは要りません。次の文を貼ります。

```text
No account is needed. Open a Japanese article, for example https://web.dev/learn/testing/get-started/what-testing-is?hl=ja , click the chibi-mimi icon and press the white button "この記事を読み上げる". The first run downloads about 10 MB of model data from Hugging Face, then the article is read aloud and the current sentence is highlighted. The link below the button, "AtodeKiku（準備中）の予告を見る", only opens a page about another app by the same developer in a new tab.
```
