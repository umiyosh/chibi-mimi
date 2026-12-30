# Chrome ウェブストア「プライバシーへの取り組み」の記入案

開発者の画面の「プライバシーへの取り組み」（Privacy practices）タブに貼る文です。
[PRIVACY.md](../PRIVACY.md)、ポップアップの説明、実際の動きと食い違うと、拡張を取り下げられることがあります（[User Data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)）。どれかを変えたら、すべてを合わせてください。

## 単一用途（Single purpose）

> 開いている日本語の記事を、利用者がボタンを押したときに、端末の中で合成した音声で読み上げること。

> Read the Japanese article in the current tab aloud, with speech synthesized on the device, when the user presses the button.

## 権限が必要な理由（Permission justification）

`manifest.json` の権限は 3 つだけです。サイトへの常時のアクセス（`host_permissions`）は求めません。

### `activeTab`

> ポップアップの「この記事を読み上げる」を押したタブだけを読み取るために使います。ページの内容から記事の本文を取り出して読み上げます。ほかのタブや、ボタンを押していないページにはアクセスしません。

> Used to read only the tab where the user presses the read button, so that the article's text can be extracted and read aloud. Other tabs, and pages where the button was not pressed, are not accessed.

### `scripting`

> ボタンを押したタブで、同梱のスクリプトと CSS を 1 回動かすために使います。ページの内容を拡張に渡し、読んでいる文に印を付け、本文のクリックで読む位置を変えられるようにします。

> Used to run the packaged script and CSS in that tab. They hand the page's content to the extension, mark the sentence being read, and let the user click the text to move the reading there.

### `offscreen`

> 記事の本文の解析（DOMParser）、音声の合成（Web Worker）、再生を、見えない文書で行うために使います。ポップアップを閉じても読み上げを続けるために必要です。

> Used to parse the article (DOMParser), synthesize speech (Web Worker) and play it in an offscreen document, so that the reading continues after the popup closes.

### 最小かどうかの確認

| 権限        | 使う場所                                  | 外すとどうなるか                                             |
| ----------- | ----------------------------------------- | ------------------------------------------------------------ |
| `activeTab` | `src/popup/popup.ts` の `openActiveTab`   | タブを読めない。代わりは全サイトへのアクセス権になり、広がる |
| `scripting` | 同じ関数の `insertCSS` と `executeScript` | 本文を取り出せず、印も付かない                               |
| `offscreen` | `src/popup/popup.ts` の `ensurePlayer`    | ポップアップを閉じると音が止まる                             |

`chrome.tabs.query` は、タブの番号だけを使うので `tabs` の権限は要りません。使っていない権限はありません。

## リモートコード（Remote code）

「いいえ、リモートコードを使用していません」を選びます。

> The extension does not load or execute JavaScript, WebAssembly or other code from remote URLs. All code is in the package. On first use it downloads three data files from Hugging Face: two files of neural network weights and one English word dictionary. Their size and SHA-256 are fixed in the package and checked on every load.

根拠は [remote-hosted-code-audit.md](remote-hosted-code-audit.md) にあります。

## データの使用（Data usage）

端末の中だけで処理する場合も、扱うデータを申告する必要があります（[User Data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq) の 3 番）。「データを収集しない」とはしません。

| 種類                                                           | 選ぶか   | 理由                                                                               |
| -------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------- |
| Website content（ウェブサイトのコンテンツ）                    | 選ぶ     | ボタンを押したタブの HTML と文字を読み取る                                         |
| Web history（ウェブ履歴）                                      | 選ぶ     | ボタンを押したページの URL と題名を使う。訪れたページの一覧は作らない              |
| User activity（ユーザーの操作）                                | 選ぶ     | 読み上げ中のページでクリックした位置を、読む文を選ぶために使う。記録も送信もしない |
| 個人を特定できる情報、健康、財務、認証、個人的な通信、位置情報 | 選ばない | 集める処理が無い                                                                   |

選択肢の名前と説明は、変わることがあります。画面の説明を読んで、上の理由と合うかを確かめてください。

次の 3 つの確認には、すべて同意できます。

- 承認された用途を除き、データを第三者に販売、転送しない。
- 単一用途と関係のない目的に使わない。
- 信用力の判断や融資の目的に使わない。

## プライバシーポリシーの URL

> https://umiyosh.github.io/chibi-mimi-site/privacy/

[PRIVACY.md](../PRIVACY.md) と同じ文を、紹介のページと同じサイトで公開しています。どちらかを変えたら、もう片方も合わせてください。

## 実際の動きと合わせた点

| 書いたこと                         | 確かめ方                                                                                                                                                                                                |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ページの内容と URL を送らない      | `npm run e2e network` で、接続先が `huggingface.co` と `us.aws.cdn.hf.co` だけだった。再起動後は 0 本                                                                                                   |
| ページの内容を保存しない           | 組み立てた拡張で、保存の処理は 2 つだけ。`fetch.mjs` の Cache Storage には取得したモデルと辞書、`src/voice.ts` の `localStorage` には選んだ声の名前が入る。`chrome.storage`、`indexedDB` は使っていない |
| ボタンを押したときだけ読み取る     | `content_scripts` と `host_permissions` は `manifest.json` に無く、スクリプトを動かすのは `openActiveTab` だけ                                                                                          |
| 予告のリンクで記事の情報を渡さない | `npm run e2e preview-link` で、開いたページへの要求は 1 本だけだった。中に記事の URL も参照元も無く、開いたページから見える参照元も空だった                                                             |
| 解析や広告が無い                   | 組み立てた拡張の通信の処理は、モデル、辞書、同梱の WebAssembly を読む `fetch` だけ                                                                                                                      |
