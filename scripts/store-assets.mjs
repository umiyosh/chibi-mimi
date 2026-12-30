// Writes the Chrome Web Store screenshots and the small promotional image to docs/assets/store/.
//
//   npm run build && node scripts/store-assets.mjs
//
// Runs dist/extension in the throwaway Chrome for Testing of the end-to-end tests, on the two articles below, which were
// written for these pictures. A capture of the article does not show the toolbar popup, so the popup is captured in a tab
// of its own and placed where Chrome shows it, over the capture of the article taken at the same moment. Needs the
// network for the voice model.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { launch, newProfile, root, startProxy, testExtension } from "../tests/e2e/harness.mjs"
import { command, marksOn, seek, snapshot, until } from "../tests/e2e/player.mjs"

const out = join(root, "docs", "assets", "store")
const popups = join(root, "artifacts", "store")
for (const folder of [out, popups]) mkdirSync(folder, { recursive: true })

const page = ({
  site,
  title,
  date,
  colors,
  body
}) => `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>${title}</title><style>
  html { scrollbar-width: none; }
  body { margin: 0; background: ${colors.page}; color: ${colors.text}; font: 18px/2 "Hiragino Sans", "Noto Sans JP", sans-serif; }
  header { padding: 18px 96px; border-bottom: 1px solid ${colors.line}; font-weight: 700; font-size: 17px; }
  article { width: 720px; margin: 36px 0 120px 96px; }
  h1 { font-size: 32px; line-height: 1.5; margin: 0 0 8px; }
  h2 { font-size: 22px; margin: 32px 0 8px; }
  time { color: ${colors.muted}; font-size: 14px; }
  p { margin: 20px 0; }
</style></head><body><header>${site}</header><article><h1>${title}</h1><time>${date}</time>${body}</article></body></html>`

const articles = {
  "/garden": page({
    site: "ベランダ菜園ノート",
    title: "冬のベランダで育てる小さな野菜",
    date: "2026年12月20日",
    colors: { page: "#ffffff", text: "#24292f", muted: "#6b7280", line: "#e5e7eb" },
    body: `
      <p>寒い季節でも、日当たりのよいベランダなら葉物野菜を育てられます。今年は小松菜とラディッシュの種をまきました。</p>
      <p>水やりは、晴れた日の午前中に済ませます。夕方に水をやると、夜のあいだに土が冷えてしまうからです。</p>
      <h2>芽が出るまで</h2>
      <p>種をまいてから五日ほどで、最初の芽が顔を出しました。芽が重なったところは、元気なものを残して間引きます。</p>
      <p>間引いた芽は、みそ汁に入れるとおいしく食べられます。小さくても、しっかり小松菜の味がします。</p>
      <h2>これからの楽しみ</h2>
      <p>来月には、最初の収穫ができそうです。次は春に向けて、いちごの苗を植える場所を考えています。</p>`
  }),
  "/stars": page({
    site: "夜空のてびき",
    title: "はじめての冬の星座さがし",
    date: "2026年12月18日",
    colors: { page: "#12161f", text: "#dfe5ee", muted: "#8b97a8", line: "#2a3242" },
    body: `
      <p>冬は空気が澄んでいて、一年のうちでも星がよく見える季節です。まずは、南の空のオリオン座を探してみましょう。</p>
      <p>三つ並んだ星が目印です。その三つの星を左下へたどると、ひときわ明るいシリウスが見つかります。</p>
      <h2>暗さに目を慣らす</h2>
      <p>外に出てすぐは、あまり星が見えません。十五分ほど待つと、暗い星も少しずつ見えてきます。</p>
      <p>スマートフォンの画面は、明るさを下げておきます。耳で解説を聴けば、空を見上げたまま星座を探せます。</p>
      <h2>持ち物</h2>
      <p>厚手の上着と手袋、それに温かい飲み物があると安心です。</p>`
  })
}

/** `sentence` is the text the reading is moved to; without it the popup is shown before anything is read. */
const scenes = [
  { file: "screenshot-start.png", path: "/garden" },
  { file: "screenshot-reading.png", path: "/garden", sentence: "水やりは、", phase: "playing" },
  {
    file: "screenshot-paused-dark.png",
    path: "/stars",
    sentence: "その三つの星を",
    phase: "paused"
  }
]

const site = createServer((request, response) => {
  const html = articles[request.url]
  response
    .writeHead(html ? 200 : 404, { "content-type": "text/html; charset=utf-8" })
    .end(html ?? "")
})
await new Promise((resolve) => site.listen(0, "127.0.0.1", resolve))
const origin = `http://127.0.0.1:${site.address().port}`
const proxy = await startProxy()
const extension = testExtension()
const browser = await launch({ profile: newProfile(), extension, proxyPort: proxy.port })

const newPage = async (width, height) => {
  const tab = await browser.context.newPage()
  await tab.setViewportSize({ width, height })
  return tab
}
const dataUrl = (png) => `data:image/png;base64,${png.toString("base64")}`

async function render(html, width, height, file) {
  const tab = await newPage(width, height)
  await tab.setContent(`<style>body { margin: 0; overflow: hidden }</style>${html}`)
  await tab.screenshot({ path: join(out, file) })
  await tab.close()
  console.log(`wrote docs/assets/store/${file}`)
}

/** The article and the popup at one moment: taken again if the reading went on to the next sentence in between. */
async function capture(article, popup, phase) {
  for (let i = 0; i < 5; i++) {
    const before = phase && (await until(popup, ({ state }) => state.phase === phase)).state
    const shots = [await article.screenshot(), await popup.locator("body").screenshot()]
    const after = phase && (await snapshot(popup)).state
    if (before?.index === after?.index && before?.phase === after?.phase) return shots
  }
  throw new Error("the reading moved on during every capture")
}

/** Reads the article and moves the reading, sentence by sentence, to the one that starts with `sentence`. */
async function readFrom(article, popup, sentence, phase) {
  await article.bringToFront()
  await popup.click("#read")
  const { total } = (await until(popup, ({ state }) => state.phase === "playing")).state
  if (phase === "paused") await command(popup, { type: "pause" })
  for (let index = 0; !(await marksOn(article)).reading.startsWith(sentence); index++) {
    if (index === total) throw new Error(`no sentence starts with ${sentence}`)
    await seek(popup, index)
    await sleep(150)
  }
}

try {
  for (const { file, path, sentence, phase } of scenes) {
    const article = await newPage(1280, 800)
    await article.goto(origin + path)
    const popup = await newPage(300, 400)
    await popup.goto(`chrome-extension://${extension.id}/popup.html`)
    if (sentence) await readFrom(article, popup, sentence, phase)
    // The button that was clicked still has the mouse over it.
    await popup.mouse.move(0, 0)
    const [articleShot, popupShot] = await capture(article, popup, phase)
    writeFileSync(join(popups, file.replace("screenshot", "popup")), popupShot)
    await render(
      `<img src="${dataUrl(articleShot)}" style="display: block">
       <img src="${dataUrl(popupShot)}" style="position: absolute; top: 12px; right: 32px; border-radius: 10px; box-shadow: 0 8px 28px rgb(0 0 0 / 0.35)">`,
      1280,
      800,
      file
    )
    if (sentence) await command(popup, { type: "stop" })
    await popup.close()
    await article.close()
  }

  const line = (width, marked) =>
    `<div style="width: ${width}px; height: 12px; margin-top: 14px; border-radius: 6px; background: ${marked ? "#1657e8" : "#c3cad6"}"></div>`
  await render(
    `<div style="width: 440px; height: 280px; display: flex; align-items: center; justify-content: center; gap: 28px; background: #1657e8">
       <img src="${dataUrl(readFileSync(join(root, "static", "icons", "128.png")))}" width="128" height="128">
       <div style="box-sizing: border-box; width: 212px; height: 196px; padding: 12px 22px; border-radius: 16px; background: #ffffff">
         ${line(110)}${line(168)}
         <div style="margin: 12px -10px 0; padding: 1px 10px 14px; border-radius: 8px; background: #a9c6ff">${line(168, true)}${line(124, true)}</div>
         ${line(168)}
       </div>
     </div>`,
    440,
    280,
    "promo-small-440x280.png"
  )
} finally {
  await browser.close()
  proxy.close()
  site.close()
}
