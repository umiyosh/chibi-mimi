import { writeFileSync } from "node:fs"

/** Writes 16-bit mono PCM, given as Buffers of little-endian samples, to a WAV file. */
export function writeWav(path, pcmBuffers, sampleRate) {
  const data = Buffer.concat(pcmBuffers)
  const header = Buffer.alloc(44)
  header.write("RIFF", 0)
  header.writeUInt32LE(36 + data.length, 4)
  header.write("WAVEfmt ", 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write("data", 36)
  header.writeUInt32LE(data.length, 40)
  writeFileSync(path, Buffer.concat([header, data]))
}

/** Float samples in [-1, 1] as 16-bit PCM. */
export function toPcm(samples) {
  const pcm = Buffer.alloc(samples.length * 2)
  samples.forEach((v, i) =>
    pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), i * 2)
  )
  return pcm
}
