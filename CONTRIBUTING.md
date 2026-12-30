# 開発の手引き

chibi-mimi のコードを組み立て、検査し、リリースする人のための文書です。使い方は [README](README.md) にあります。

[![CI](https://github.com/umiyosh/chibi-mimi/actions/workflows/ci.yml/badge.svg)](https://github.com/umiyosh/chibi-mimi/actions/workflows/ci.yml)

## 組み立て方

Node.js 22 以降が要ります。

```sh
git clone https://github.com/umiyosh/chibi-mimi.git
cd chibi-mimi
npm ci
npm run build
```

`dist/extension/` にできた拡張を、README の「[手動で入れる](README.md#手動で入れる)」の手順 2 からと同じように読み込みます。

## 検査と道具

| コマンド                             | 内容                                                                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `npm run check`                      | 通し試験（e2e）以外の検査をまとめて動かす。CI も同じ物を動かす。落ちた検査があっても最後まで進む             |
| `npm run typecheck`                  | TypeScript の型検査                                                                                          |
| `npm test`                           | 単体テスト                                                                                                   |
| `npm run test:coverage`              | 単体テストを動かし、ファイルごとのカバレッジを確かめる（行・文・関数 80%、分岐 70%）                         |
| `npm run fmt` / `npm run fmt-check`  | Prettier で書式をそろえる / そろっているかを確かめる                                                         |
| `npm run lint`                       | ESLint。型の情報を使う検査と、複雑度などの上限                                                               |
| `npm run knip`                       | 使っていないコードと、書き漏れた依存を探す                                                                   |
| `npm run quality:check`              | 品質ゲート。ESLint か knip の指摘が 1 件でもあれば落ちる                                                     |
| `npx playwright install chromium`    | e2e で使う Chrome for Testing を入れる（初回だけ）                                                           |
| `npm run e2e`                        | 使い捨てのプロファイルの Chrome で、`dist/extension/` を動かす試験。モデルを取得するのでネットワークが要る   |
| `npm run package:store`              | 配布用の `dist/chibi-mimi-<版>.zip` を作る（`zip` と `unzip` が要る）                                        |
| `npm run version:check`              | 版の番号がすべてのファイルでそろっているかを確かめる                                                         |
| `npm run vendor:check`               | `vendor/atodekiku/` に写したコードが、写したときのままかを確かめる                                           |
| `npm run sample -- blog yamato`      | 試験用の記事を Node で通しで合成し、`artifacts/samples/blog-yamato.wav` に書く。声を省くと `mio`             |
| `npm run listen -- <wav> <抽出結果>` | WAV を音声認識で聞き取り、読むはずの文と比べる。抽出結果は、e2e が書く `artifacts/e2e/extracted-<記事>.json` |

確かめた内容と計測値は [docs/verification.md](docs/verification.md) にあります。

## リリース

1. `package.json`、`package-lock.json`、`static/manifest.json` の版を上げ、`CHANGELOG.md` の先頭に `## [x.y.z] - YYYY-MM-DD` の節を足して、`main` にマージします。版がそろっていないと、CI が失敗します。
2. `main` の CI が通ったら、そのコミットにタグを付けて送ります。

   ```sh
   git tag v0.2.0
   git push origin v0.2.0
   ```

3. GitHub Actions が版を照合し、zip を作り、`CHANGELOG.md` の節を説明にして GitHub Releases に載せます。

公開したタグは動かしません。直すときは、版を上げて出し直します。Chrome ウェブストアへの提出は自動では行いません。

## 仕組み

1. ボタンを押したタブから、表示中の HTML を Offscreen 文書（拡張の見えないページ）へ渡します。
2. Offscreen 文書が本文を取り出し、読み上げる文に分けます。
3. Web Worker が 1 文ずつ合成します。最初の文ができ次第鳴らし、再生中の文より最大 3 文先まで合成しておきます。
4. 再生の状態は Offscreen 文書だけが持ちます。ポップアップは状態を表示して、操作を伝えます。
5. 本文のクリックと印は、取り出した文と、ページの文字の位置との対応を使います（`src/locate.ts`）。印は CSS Custom Highlight API で付けるので、ページの HTML は変わりません。
6. 読み上げ中は、記事のタブで、最初の文より後に文字が足されたかを見ています。足されたら HTML といまの文の位置を渡し直し、まだ読んでいない文だけを、足された位置に合わせて一覧に入れます（`src/page/growth.ts`、`src/pages.ts`）。続きが最後の文より上に足されることもあるので、本文の途中に入った広告と見分けます（`src/continues.ts`）。つながったページは、AutoPagerize 系の拡張が共通して付ける区切り（`autopagerize_page_info`）か、同じ題名か同じ ID の要素が並ぶことで見分け、1 ページずつ本文を取り出します。

本文の取り出しと、読み上げる文への変換は、AtodeKiku（記事を保存して聴くアプリ、非公開）のコードを `vendor/atodekiku/` に無改変で写して使います。GIGAZINE と Zenn のページだけは、本文が抜けないように `src/article.ts` で HTML を整えてから渡します。写し直すときは、`scripts/vendor-atodekiku.mjs` の commit を書き換えて、次を実行します。

```sh
node scripts/vendor-atodekiku.mjs sync --from <AtodeKiku のクローン>
```

拡張のページの通信先は、CSP（Chrome に通信先を制限させる設定）で `huggingface.co` と `*.hf.co` の 2 つに限っています。

## 使っているモデルとライブラリ

| 名前                                                                                    | 版         | 入手元                                  | ライセンス |
| --------------------------------------------------------------------------------------- | ---------- | --------------------------------------- | ---------- |
| [chibi-runtime](https://github.com/simulacra-inc/chibi-runtime)（合成の実行環境、同梱） | 0.4.0      | npm                                     | Apache-2.0 |
| Mozilla Readability（本文の取り出し、同梱）                                             | 0.6.0      | npm                                     | Apache-2.0 |
| chibi-tts int4（声のモデル、3.1 MB、声は `mio` と `yamato`）                            | `f1d97065` | Hugging Face `simulacra-inc/chibi-tts`  | Apache-2.0 |
| chibi-yomi int4（読みのモデル、6.8 MB）と英単語辞書                                     | `d76d99c3` | Hugging Face `simulacra-inc/chibi-yomi` | Apache-2.0 |

同梱物のライセンス文は、拡張の `licenses/` に入ります。モデルは、chibi-runtime に書かれた版と SHA-256 に照合してから使います。
