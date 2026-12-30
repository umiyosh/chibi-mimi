// Start-up: the first read in a new profile downloads the model; a restart reads it from Cache Storage; a second
// article in the same browser finds it in memory. The time is from the click to the first sentence starting.
import assert from "node:assert/strict"
import { join } from "node:path"
import { until } from "../player.mjs"
import { isModelHost, out, playing, read, session } from "../session.mjs"

export async function startUpTimes() {
  const runs = []
  for (let i = 0; i < 3; i++) {
    const s = await session()
    try {
      await read(s, "blog")
      const cold = await until(s.popup, playing)
      if (i === 0) await s.popup.screenshot({ path: join(out, "popup-playing.png") })
      const modelBytes = s.proxy.log
        .filter((e) => isModelHost(e.host))
        .reduce((sum, e) => sum + e.down, 0)
      await s.close()

      const again = await session({ profile: s.profile })
      try {
        await read(again, "news")
        const cached = await until(again.popup, playing)
        const modelConnections = again.proxy.log.filter((e) => isModelHost(e.host)).length
        await read(again, "tech")
        const warm = await until(
          again.popup,
          (snap) => playing(snap) && snap.state.title.startsWith("ブラウザだけで")
        )
        assert.equal(cached.metrics.modelWarm, false)
        assert.equal(warm.metrics.modelWarm, true)
        assert.equal(modelConnections, 0, "a restart downloaded the model again")
        const parts = ({ metrics }) => ({
          extractMs: metrics.extractMs,
          modelReadyMs: metrics.modelMs,
          firstAudioMs: metrics.firstAudioMs
        })
        runs.push({
          coldMs: cold.metrics.firstAudioMs,
          coldModelMB: +(modelBytes / 1e6).toFixed(2),
          cacheMs: cached.metrics.firstAudioMs,
          memoryMs: warm.metrics.firstAudioMs,
          breakdown: { cold: parts(cold), cache: parts(cached), memory: parts(warm) }
        })
      } finally {
        await again.close()
      }
    } finally {
      await s.close().catch(() => {})
    }
  }
  const spread = (key) => ({
    min: Math.min(...runs.map((r) => r[key])),
    max: Math.max(...runs.map((r) => r[key]))
  })
  return {
    runs,
    coldMs: spread("coldMs"),
    cacheMs: spread("cacheMs"),
    memoryMs: spread("memoryMs")
  }
}
