// The preview link opens its page in a new tab, without saying which article was open, and the reading goes on.
import assert from "node:assert/strict"
import { until } from "../player.mjs"
import { playing, read, session, site } from "../session.mjs"

export async function previewLink() {
  const s = await session()
  try {
    const address = await s.popup.getAttribute("#preview", "href")
    const requests = []
    await s.context.route(address, async (route) => {
      const request = route.request()
      requests.push({
        method: request.method(),
        url: request.url(),
        body: request.postData(),
        headers: await request.allHeaders()
      })
      await route.fulfill({ contentType: "text/html", body: "<title>preview</title>" })
    })
    await read(s, "long")
    const before = await until(s.popup, playing)
    const [opened] = await Promise.all([s.context.waitForEvent("page"), s.popup.click("#preview")])
    await opened.waitForLoadState()
    const page = await opened.evaluate(() => ({
      url: location.href,
      referrer: document.referrer,
      opener: window.opener
    }))
    assert.deepEqual(page, { url: address, referrer: "", opener: null })
    assert.equal(requests.length, 1)
    const [{ method, url: requested, body, headers }] = requests
    assert.deepEqual(
      { method, requested, body, referer: headers.referer },
      { method: "GET", requested: address, body: null, referer: undefined }
    )
    assert.ok(
      !JSON.stringify(requests).includes(site.origin),
      "the request names the article's site"
    )
    const after = await until(
      s.popup,
      (snap) => playing(snap) && snap.state.index > before.state.index
    )
    return { address, requests, sentences: [before.state.index, after.state.index] }
  } finally {
    await s.close()
  }
}
