# プライバシーポリシー

[English](#privacy-policy)

発効日: 2026-12-29

Chrome 拡張機能「chibi-mimi」（ちびみみ）が扱うデータについて説明します。

## 要点

- 拡張は、ポップアップの「この記事を読み上げる」（読み上げ中は「この記事を最初から読む」）を押したときだけ、そのタブを読み取ります。読み上げ中に、そのページへ文字（続きのページ、コメント、広告など）が足されたときは、同じページをもう一度読み取ります。
- 音声は端末の中で作ります。ページの内容と URL は、開発者にも第三者にも送りません。
- 開発者はこの拡張のためのサーバーを持たず、利用者のデータを受け取りません。
- 拡張が通信するのは、音声モデルを Hugging Face から取得するときだけです。

## 読み取るデータと使い道

| データ                                          | 使い道                                                                   |
| ----------------------------------------------- | ------------------------------------------------------------------------ |
| ボタンを押したタブのページの内容（HTML と文字） | 記事の題名と本文を見つけ、読み上げる文に分ける。読んでいる文に印を付ける |
| そのページの URL                                | 記事の本文を取り出すときの手がかりにする                                 |
| 読み上げ中に、そのページでクリックした位置      | 押した文から読み上げる                                                   |

ページの内容には、そのページに表示された個人的な情報が含まれることがあります。その場合も、扱いは上の表と同じです。
ボタンを押していないタブと、閲覧履歴の一覧、Cookie、パスワードは読み取りません。

## 保存するデータ

- ページの内容、URL、作った音声は、Chrome のメモリの中だけで使います。ファイルや拡張の保存領域には書きません。
- 取得した音声モデルと英単語の辞書は、次回から通信しなくて済むように、Chrome の Cache Storage（拡張ごとの保存領域）に保存します。中に利用者のデータは入りません。
- ポップアップで選んだ声の名前を、次回も同じ声で読むために、Chrome の localStorage（拡張ごとの保存領域）に保存します。外には送りません。

## 外部との通信

初めて読み上げるとき、音声モデルと辞書（合わせて約 10 MB）を Hugging Face（`huggingface.co` と `*.hf.co`）から取得します。保存したモデルが消えたときも、取得し直します。
この通信で、ページの内容と URL は送りません。ほかの Web サイトを開くときと同じように、IP アドレスやブラウザーの種類は Hugging Face に伝わります。その扱いは [Hugging Face のプライバシーポリシー](https://huggingface.co/privacy) に従います。

ポップアップの「AtodeKiku（準備中）の予告を見る」を押すと、同じ開発者のアプリ「AtodeKiku」を予告するページが、新しいタブで開きます。押さなければ開きません。
読んでいる記事の内容、題名、URL は、そのページに渡しません。ほかの Web サイトを開くときと同じように、IP アドレスやブラウザーの種類は、ページの配信元に伝わります。

解析、広告、エラー収集のサービスは使っていません。

## Chrome ウェブストアの「Limited Use」への適合

この拡張によるデータの利用は、Chrome ウェブストアの [User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/policies) に、Limited Use の要件を含めて従います。
データは、開いている記事を読み上げるという 1 つの目的だけに使います。販売、広告、信用の判断には使わず、第三者へ渡しません。開発者を含め、人がデータを読むことはありません。

## 利用者ができること

- ポップアップの「停止」で、読み上げを終える。
- `chrome://extensions` で拡張を無効にする、または削除する。

## 問い合わせ

X（@umiyosh）へお願いします: https://x.com/umiyosh

X の投稿と返信は誰でも読めます。個人的な情報は書かないでください。

## 変更

拡張の動きや決まりが変わったときは、この文書を更新し、発効日を改めます。

---

# Privacy Policy

Effective date: 2026-12-29

This policy covers the Chrome extension "chibi-mimi".

## Summary

- The extension reads a tab only when you press the read button in its popup. While it is read aloud, the extension reads the same page again when text is added to it, such as the next page, comments or advertisements.
- Speech is made on your device. The page's content and URL are not sent to the developer or to anyone else.
- The developer runs no server for this extension and receives no user data.
- The extension uses the network only to download its voice model from Hugging Face.

## Data it reads, and why

| Data                                                                          | Use                                                                                               |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| The content (HTML and text) of the page in the tab where you press the button | To find the article's title and body, split them into sentences, and mark the sentence being read |
| That page's URL                                                               | To help extract the article's body                                                                |
| Where you click on that page while it is being read                           | To read from the sentence you clicked                                                             |

A page's content can include personal information that the page shows. It is handled in the same way.
The extension does not read tabs where you have not pressed the button, your list of visited pages, cookies or passwords.

## Data it keeps

- The page's content, its URL and the speech are used only in Chrome's memory. They are not written to files or to the extension's storage.
- The voice model and an English word dictionary are kept in Chrome's Cache Storage for the extension, so that they are not downloaded again. They hold no user data.
- The name of the voice you choose in the popup is kept in Chrome's localStorage for the extension, so that the next reading uses the same voice. It is not sent anywhere.

## Network use

The first time you read an article, the extension downloads the voice model and the dictionary (about 10 MB) from Hugging Face (`huggingface.co` and `*.hf.co`). It downloads them again if the kept copy is gone.
The page's content and URL are not sent. As with any website, Hugging Face receives your IP address and browser type, and handles them under [its privacy policy](https://huggingface.co/privacy).

Pressing "AtodeKiku（準備中）の予告を見る" (See the preview of AtodeKiku, in preparation) in the popup opens a page about AtodeKiku, another app by the same developer, in a new tab. It opens only when you press it.
The article's content, title and URL are not passed to that page. As with any website, the host of the page receives your IP address and browser type.

The extension uses no analytics, advertising or error collection service.

## Chrome Web Store Limited Use

The extension's use of data complies with the Chrome Web Store [User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/policies), including the Limited Use requirements.
Data is used only for the extension's single purpose, reading the open article aloud. It is not sold, not used for advertising or to judge creditworthiness, and not transferred to third parties. No person, the developer included, reads it.

## Your controls

- Press "停止" (Stop) in the popup to end the reading.
- Turn the extension off, or remove it, at `chrome://extensions`.

## Contact

Contact @umiyosh on X: https://x.com/umiyosh

Posts and replies on X are public. Do not put personal information in them.

## Changes

When the extension's behavior or the rules change, this document is updated with a new effective date.
