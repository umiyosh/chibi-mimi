# 外部のコードを動かさない決まりの確認

確認日: 2026-12-26。対象は、版 0.2.0 のコードから `npm run build` で作った `dist/extension/` です。

## 結論

拡張の外から取得して実行するコードはありません。
初回に Hugging Face から取得する 3 つのファイルは、音声モデルの数値と英単語の辞書です。計算の手順は、すべて拡張に同梱した JavaScript と WebAssembly にあります。

審査の担当者がどう判断するかまでは分かりません。取得そのものを無くす方法は「[取得を無くす場合](#取得を無くす場合)」に書きました。

## 決まり

- 拡張のファイルの外から読み込んでブラウザーが実行する物（JavaScript、WebAssembly など）は禁止です。データ、JSON、CSS は含みません。[Deal with remote hosted code violations](https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code)
- 外部のデータは読み込めますが、ロジックを含んではいけません。遠隔から取得した複雑な命令を動かすインタープリターを作ることも、命令をデータとして取得する場合を含めて禁止です。[Additional Requirements for Manifest V3](https://developer.chrome.com/docs/webstore/program-policies/mv3-requirements)
- 機械学習のモデルについては、Google の TensorFlow.js の解説が、Manifest V3 の決まりに合わせてスクリプトを同梱したうえで、「TensorFlow.js のモデルのような外部のリソースは読み込める」と書いています。[Deploy a Chrome extension with TensorFlow.js](https://www.tensorflow.org/js/tutorials/deployment/web_ml_in_chrome)

## 外から取得する物

| ファイル               | 中身                                           | サイズ |
| ---------------------- | ---------------------------------------------- | ------ |
| `chibi-tts-int4.gguf`  | 声のモデルの重み（数値）と、その並び方の情報   | 3.1 MB |
| `chibi-yomi-int4.gguf` | 読みのモデルの重み（数値）と、その並び方の情報 | 6.8 MB |
| `words.tsv`            | 英単語と読みがなの対応表                       | 0.2 MB |

- 取得する版、サイズ、SHA-256 は、同梱した `vendor/chibi-runtime/js/catalog.mjs` に固定してあります。違う中身は、`fetch.mjs` が使わずにエラーにします。
- 重みは WebAssembly のメモリに写し、行列の計算に使います。`eval` や `import` には渡しません。
- 配布元がファイルを差し替えても、拡張の動きは変わりません。SHA-256 が合わず、読み込みに失敗するだけです。

## 組み立てた拡張の検索結果

| 調べた物                                                        | 結果                                                                                                                                         |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `eval(`、`new Function`、`importScripts`、`<script>` を作る処理 | なし                                                                                                                                         |
| `<script>` タグ                                                 | `popup.html` と `offscreen.html` に 1 つずつ。どちらも同梱の `popup.js` と `offscreen.js` を指す                                             |
| `import()`                                                      | 6 か所。4 か所は同梱の `../dist/{tts,yomi}/web/` の下を固定の文字列で指す。残る 2 か所は `load.mjs` にあり、拡張からは呼ばれない（次の段落） |
| `.wasm`                                                         | 4 ファイル。すべて同梱。`import.meta.url` からの相対の場所で読み込む                                                                         |
| ソースマップ                                                    | なし                                                                                                                                         |

`load.mjs` の残る 2 か所は、引数で渡した場所の JavaScript を読み込む `runtime()` と、Node.js のときだけファイルを読む `readFile()` です。chibi-runtime の自作ページと Node.js のための関数です。拡張の CSP は `script-src 'self' 'wasm-unsafe-eval'` なので、外の JavaScript は読み込めません。

## `https://` の文字列

| 文字列                                                       | 用途                                                                 |
| ------------------------------------------------------------ | -------------------------------------------------------------------- |
| `https://huggingface.co`                                     | 音声モデルの取得先（`fetch.mjs`）と、CSP の許可先（`manifest.json`） |
| `https://*.hf.co`                                            | Hugging Face が転送する配信用のホスト。CSP の許可先                  |
| `https://chibi-runtime.invalid/…`                            | Cache Storage の鍵の名前。通信はしない                               |
| `https://schema.org/…`                                       | Mozilla Readability が記事の種類を見分ける文字列                     |
| `developer.mozilla.org`、`en.wikipedia.org`、`searchfox.org` | Mozilla Readability のコメントの中の参考リンク                       |

## 実際の通信

`npm run e2e network` で、隔離した Chrome for Testing の通信をすべて記録しました。

- 初回の読み上げで、拡張を使わないときより増えた接続先は、`huggingface.co` と `us.aws.cdn.hf.co` だけでした。受信は合わせて約 10 MB です。
- Chrome を再起動した後の読み上げでは、増えた接続は 0 本でした。

## 調べ直す方法

```sh
npm run build
grep -rnE 'eval\(|new Function|importScripts|<script|import\(' dist/extension
grep -rhoE 'https?://[^"`) >]+' dist/extension --include='*.js' --include='*.mjs' --include='*.json' --include='*.html' | sort | uniq -c
npm run e2e network
```

## 取得を無くす場合

3 つのファイルを拡張に同梱すると、外部の取得も、Hugging Face への通信も無くなります。

- chibi-runtime の `load` と `fetchModel` は、`base` に同梱したフォルダーを渡すと、そこから読みます。SHA-256 の照合は同じです。
- 拡張の大きさは、約 10 MB 増えます。ストアの上限は 2 GB です。[Publish in the Chrome Web Store](https://developer.chrome.com/docs/webstore/publish)
- CSP の `connect-src` を `'self'` だけにでき、初回から通信なしで使えます。
- モデルを配る側になるので、Apache License 2.0 の全文の同梱が要ります。全文は、すでに `licenses/chibi-runtime.txt` に入っています。

審査で外部のコードを疑われたときの、確実な直し方です。
