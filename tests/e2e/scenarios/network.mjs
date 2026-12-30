// Every connection the browser made elsewhere, against a baseline in which the extension is not used. The first
// read may reach only Hugging Face, for the model; after a restart, reading reaches nothing at all.
import assert from "node:assert/strict"
import { setTimeout as sleep } from "node:timers/promises"
import { until } from "../player.mjs"
import { isModelHost, playing, read, session, url } from "../session.mjs"

export async function network() {
  const hosts = (log) => [...new Set(log.map((e) => e.host))].sort()
  const beyondBaseline = (log, baseline) => hosts(log).filter((host) => !baseline.includes(host))
  const idle = await session()
  let baseline
  try {
    await idle.article.goto(url("long"))
    await sleep(15_000)
    baseline = hosts(idle.proxy.log)
  } finally {
    await idle.close()
  }
  const first = await session()
  let firstRead
  try {
    await read(first, "long")
    await until(first.popup, playing)
    await sleep(15_000)
    firstRead = {
      hostsBeyondBaseline: beyondBaseline(first.proxy.log, baseline),
      connections: first.proxy.log
        .filter((e) => !baseline.includes(e.host))
        .map(({ kind, host, up, down }) => ({ kind, host, up, down }))
    }
  } finally {
    await first.close()
  }
  const again = await session({ profile: first.profile })
  try {
    await read(again, "long")
    await until(again.popup, playing)
    await sleep(15_000)
    const afterRestart = {
      hosts: hosts(again.proxy.log),
      hostsBeyondBaseline: beyondBaseline(again.proxy.log, baseline)
    }
    assert.ok(
      firstRead.hostsBeyondBaseline.every(isModelHost),
      `first read reached ${firstRead.hostsBeyondBaseline.join(", ")}`
    )
    assert.ok(
      firstRead.connections.every((e) => e.kind === "connect"),
      "a plain HTTP request left the browser"
    )
    assert.deepEqual(afterRestart.hostsBeyondBaseline, [], "reading after a restart reached a host")
    return { baselineHosts: baseline, firstRead, afterRestart }
  } finally {
    await again.close()
  }
}
