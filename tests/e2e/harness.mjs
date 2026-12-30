// The isolated browser the end-to-end run drives: a throwaway Chrome for Testing profile with the built extension, the
// self-made articles served from 127.0.0.1, and a proxy that records every connection the browser makes elsewhere.
import { spawn } from "node:child_process"
import { createHash } from "node:crypto"
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from "node:fs"
import { createServer } from "node:http"
import { connect } from "node:net"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { fileURLToPath } from "node:url"
import { chromium } from "playwright"

const here = dirname(fileURLToPath(import.meta.url))
export const root = join(here, "..", "..")

/** A long article whose sentences say where they are, so that skips, repeats and reordering can be heard and read. */
export function longArticle(paragraphs = 60) {
  const body = Array.from(
    { length: paragraphs },
    (_, i) =>
      `<p>第${i + 1}段落の最初の文です。この段落では、長い記事を順番に読み上げられるかを確かめます。第${i + 1}段落はここで終わります。</p>`
  ).join("\n")
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>長い記事の読み上げ試験</title></head><body>
<nav><a href="/">ホーム</a> <a href="/menu">メニュー</a></nav>
<article><h1>長い記事の読み上げ試験</h1>${body}</article>
<footer>フッターの文は読まれません</footer></body></html>`
}

/** The title and the sentences of an article in three pages; page 2 is the longest, as pages differ in length. */
export const pagesTitle = "灯台守の三日間"
export const pagesOf = [
  [
    "初日の朝は、霧が深く出ました。",
    "灯台守は、階段を百段のぼります。",
    "レンズを布で磨きました。",
    "昼には霧が晴れて、船が三隻見えました。"
  ],
  [
    "二日目は、強い風が吹きました。",
    "窓の留め金を、ひとつずつ確かめます。",
    "郵便船は、昼を過ぎても来ませんでした。",
    "夕方には、波が堤防を越えます。",
    "灯台守は、予備の電池を運びました。",
    "夜の明かりは、いつもより長く回ります。"
  ],
  [
    "三日目に、海は静かになりました。",
    "郵便船が、手紙の束を届けます。",
    "灯台守は、日誌の最後の行を書きました。",
    "次の当番は、来週の月曜日に来ます。"
  ]
]
export const pagesSentences = [pagesTitle, ...pagesOf.flat()]
/** What stands below the text on each page of `pages-closing.html`, and is read as the end of the article. */
export const closingLines = ["Photos by Misaki News.", "© Misaki News, Inc. All Rights Reserved."]

/** One of those pages. Each has the title, an advertisement, related articles and page numbers again. */
function articlePage(number, closing = []) {
  const body = pagesOf[number - 1]
  if (!body) return null
  const paragraphs = body.map((it, i) => (i % 2 ? "" : `<p>${it}${body[i + 1] ?? ""}</p>`)).join("")
  const numbers = pagesOf
    .map((_, i) => (i + 1 === number ? `<b>${i + 1}</b>` : `<a href="?p=${i + 1}">${i + 1}</a>`))
    .join(" ")
  const next = pagesOf[number] ? ` <a rel="next" href="?p=${number + 1}">次のページ</a>` : ""
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>${pagesTitle} | みさき新聞</title></head><body>
<nav><a href="/">ホーム</a> <a href="/menu">メニュー</a></nav>
<main><article class="story"><h1>${pagesTitle}</h1><div class="text">${paragraphs}</div>${closing.map((it) => `<p class="closing">${it}</p>`).join("")}
<div class="ad"><p>広告です。冬の帽子を、半額で売っています。</p></div>
<div class="numbers">${numbers}${next}</div>
<div class="related"><h2>関連記事</h2><ul><li><a href="/a">港の食堂が、新しい献立を始めました</a></li><li><a href="/b">島の学校に、図書室ができました</a></li></ul></div>
</article></main>
<footer>フッターの文は読まれません</footer></body></html>`
}

export async function serveFixtures() {
  const server = createServer((request, response) => {
    const { pathname, searchParams } = new URL(request.url, "http://x")
    const name = pathname.replace(/^\/fixtures\//, "")
    const file = join(here, "fixtures", name)
    const made = {
      "long.html": () => longArticle(),
      "pages.html": () => articlePage(Number(searchParams.get("p") ?? 1)),
      "pages-closing.html": () => articlePage(Number(searchParams.get("p") ?? 1), closingLines)
    }[name]
    const html =
      made?.() ?? (existsSync(file) && name.endsWith(".html") ? readFileSync(file, "utf8") : null)
    response.writeHead(html ? 200 : 404, { "content-type": "text/html; charset=utf-8" })
    response.end(html ?? "not found")
  })
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => server.close() }
}

/**
 * An HTTP proxy that logs each connection: its host and the bytes sent each way. Hosts matching `block` are refused,
 * to make a model download fail. Behind another proxy (HTTPS_PROXY, as in a sandbox) it tunnels through that one.
 */
export async function startProxy({ block = () => false } = {}) {
  const log = []
  const upstream =
    process.env.HTTPS_PROXY || process.env.https_proxy
      ? new URL(process.env.HTTPS_PROXY || process.env.https_proxy)
      : null
  const server = createServer((request, response) => {
    log.push({
      kind: "http",
      host: request.headers.host,
      url: request.url,
      up: Number(request.headers["content-length"] ?? 0),
      down: 0,
      blocked: true
    })
    response.writeHead(502).end()
  })
  server.on("connect", (request, client, head) => {
    const [host, port] = request.url.split(":")
    const entry = {
      kind: "connect",
      host,
      port: Number(port),
      up: head.length,
      down: 0,
      blocked: block(host),
      at: Date.now()
    }
    log.push(entry)
    if (entry.blocked) {
      client.end("HTTP/1.1 403 Forbidden\r\n\r\n")
      return
    }
    const remote = upstream
      ? connect(Number(upstream.port), upstream.hostname)
      : connect(Number(port), host)
    const open = () => {
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n")
      if (head.length) remote.write(head)
      client.on("data", (chunk) => {
        entry.up += chunk.length
      })
      remote.on("data", (chunk) => {
        entry.down += chunk.length
      })
      client.pipe(remote).pipe(client)
    }
    if (upstream) {
      remote.once("connect", () =>
        remote.write(`CONNECT ${request.url} HTTP/1.1\r\nHost: ${request.url}\r\n\r\n`)
      )
      remote.once("data", (reply) =>
        String(reply).startsWith("HTTP/1.1 200") ? open() : client.destroy()
      )
    } else {
      remote.once("connect", open)
    }
    remote.on("error", () => client.destroy())
    client.on("error", () => remote.destroy())
  })
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
  return { port: server.address().port, log, close: () => server.close() }
}

/** Chrome names an unpacked extension by the SHA-256 of its path, written with the letters a to p. */
const unpacked = (path) => ({
  path,
  id: [...createHash("sha256").update(path).digest("hex").slice(0, 32)]
    .map((c) => String.fromCharCode(97 + parseInt(c, 16)))
    .join("")
})

/** The extension as it is released. It may read a page only after `pressToolbarButton`. */
export const builtExtension = () => unpacked(realpathSync(join(root, "dist", "extension")))

/**
 * A copy of the built extension whose manifest also grants http://127.0.0.1/*, for the scenarios that open the popup as
 * a tab: only the toolbar button grants activeTab. Nothing else differs from dist/extension.
 */
export function testExtension() {
  const path = realpathSync(mkdtempSync(join(tmpdir(), "chibi-mimi-ext-")))
  cpSync(join(root, "dist", "extension"), path, { recursive: true })
  const manifest = JSON.parse(readFileSync(join(path, "manifest.json"), "utf8"))
  writeFileSync(
    join(path, "manifest.json"),
    JSON.stringify({ ...manifest, host_permissions: ["http://127.0.0.1/*"] }, null, 2)
  )
  return unpacked(path)
}

/** Presses the extension's toolbar button with `page` as the active tab, as a user does; Chrome opens the popup. */
export async function pressToolbarButton({ cdp }, extension, page) {
  await page.bringToFront()
  const { targetInfos } = await cdp.send("Target.getTargets", { filter: [{ type: "tab" }] })
  const { targetId } = targetInfos.find((it) => it.url === page.url())
  await cdp.send("Extensions.triggerAction", { id: extension.id, targetId })
}

export const newProfile = () => mkdtempSync(join(tmpdir(), "chibi-mimi-profile-"))

/** Chrome for Testing, headless, with a fresh or reused profile; muted, so nothing plays on this computer's speakers. */
export async function launch({ profile, extension, proxyPort }) {
  const args = [
    "--headless=new",
    `--user-data-dir=${profile}`,
    "--remote-debugging-port=0",
    `--load-extension=${extension.path}`,
    `--disable-extensions-except=${extension.path}`,
    // Lets DevTools press the toolbar button.
    "--enable-unsafe-extension-debugging",
    `--proxy-server=http://127.0.0.1:${proxyPort}`,
    "--mute-audio",
    "--use-mock-keychain",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-sync",
    "--disable-default-apps",
    "--disable-domain-reliability",
    "--disable-client-side-phishing-detection",
    "--metrics-recording-only",
    "--disable-features=OptimizationHints,MediaRouter,Translate,AutofillServerCommunication",
    // GitHub's Ubuntu runners refuse the user namespaces that Chrome's own sandbox needs; Playwright drops it there too.
    ...(process.platform === "linux" ? ["--no-sandbox"] : []),
    "about:blank"
  ]
  const portFile = join(profile, "DevToolsActivePort")
  rmSync(portFile, { force: true })
  const child = spawn(chromium.executablePath(), args, { stdio: ["ignore", "ignore", "pipe"] })
  let stderr = ""
  child.stderr.on("data", (chunk) => {
    stderr = (stderr + chunk).slice(-4000)
  })
  for (let i = 0; i < 1200 && !existsSync(portFile) && child.exitCode === null; i++) await sleep(50)
  if (!existsSync(portFile)) {
    child.kill()
    throw new Error(`Chrome did not start (exit code ${child.exitCode}):\n${stderr}`)
  }
  const port = readFileSync(portFile, "utf8").split("\n")[0]
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
  const context = browser.contexts()[0]
  const cdp = await browser.newBrowserCDPSession()
  const close = async () => {
    await browser.close().catch(() => {})
    child.kill()
    await new Promise((resolve) =>
      child.exitCode === null ? child.once("exit", resolve) : resolve()
    )
  }
  return { browser, context, cdp, close }
}

/** A page of the extension that Playwright does not hand out, by the end of its URL: commands for it, and `evaluate`. */
export async function attach(cdp, urlEnd) {
  let target
  for (let i = 0; i < 100 && !target; i++) {
    const { targetInfos } = await cdp.send("Target.getTargets")
    target = targetInfos.find((t) => t.url.endsWith(urlEnd))
    if (!target) await sleep(50)
  }
  if (!target) throw new Error(`no page ${urlEnd}`)
  const { sessionId } = await cdp.send("Target.attachToTarget", {
    targetId: target.targetId,
    flatten: false
  })
  let next = 0
  const pending = new Map()
  cdp.on("Target.receivedMessageFromTarget", (event) => {
    if (event.sessionId !== sessionId) return
    const message = JSON.parse(event.message)
    pending.get(message.id)?.(message)
  })
  const send = async (method, params) => {
    const id = ++next
    const reply = new Promise((resolve) => pending.set(id, resolve))
    await cdp.send("Target.sendMessageToTarget", {
      sessionId,
      message: JSON.stringify({ id, method, params })
    })
    const { result, error } = await reply
    if (error || result.exceptionDetails)
      throw new Error(JSON.stringify(error ?? result.exceptionDetails))
    return result
  }
  const evaluate = async (expression) =>
    (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result
      .value
  return { send, evaluate }
}

/** Runs an expression in the extension's offscreen document. */
export const offscreen = async (cdp) => (await attach(cdp, "/offscreen.html")).evaluate

/**
 * Wraps AudioBufferSourceNode in the offscreen document to record what actually plays: when each clip starts, how
 * long it is, its samples, and the most clips sounding at one moment by the audio clock. A clip sounds from its start
 * until its end or until it is stopped. The worker's requests and answers tell which sentence a clip speaks,
 * and in which voice.
 */
export const recordAudio = `(() => {
  const rec = (globalThis.__chibiAudio = { clips: [], maxActive: 0, context: null });
  const sounding = [];
  const spoken = [];
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const watched = new WeakSet();
  const asked = new Map();
  const postMessage = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (request, ...rest) {
    if (!watched.has(this)) {
      watched.add(this);
      this.addEventListener("message", ({ data }) => {
        if (data.type === "audio") spoken.push({ ...asked.get(data.id), samples: data.samples.slice() });
      });
    }
    if (request.type === "speak") asked.set(request.id, { text: request.text, voice: request.voice });
    return postMessage.call(this, request, ...rest);
  };
  const start = AudioBufferSourceNode.prototype.start;
  const stop = AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.start = function (...args) {
    const now = this.context.currentTime;
    const samples = this.buffer.getChannelData(0);
    let peak = 0;
    for (const v of samples) peak = Math.max(peak, Math.abs(v));
    rec.context = this.context;
    // The player hears of a finished sentence before this recorder does, so its text is looked up when it is read.
    const speech = () => spoken.findLast((it) => same(it.samples, samples));
    rec.clips.push({ get text() { return speech()?.text; }, get voice() { return speech()?.voice; }, at: Date.now(), seconds: this.buffer.duration, sampleRate: this.buffer.sampleRate, peak, samples: samples.slice() });
    for (let i = sounding.length - 1; i >= 0; i--) if (sounding[i].stopped || now >= sounding[i].end - 0.005) sounding.splice(i, 1);
    this.__clip = { end: now + this.buffer.duration, stopped: false };
    sounding.push(this.__clip);
    rec.maxActive = Math.max(rec.maxActive, sounding.length);
    return start.apply(this, args);
  };
  AudioBufferSourceNode.prototype.stop = function (...args) {
    if (this.__clip) this.__clip.stopped = true;
    return stop.apply(this, args);
  };
  return true;
})()`
