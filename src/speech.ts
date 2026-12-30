// An extracted article as the sentences to speak, in order. The Markdown body that AtodeKiku's extraction gives is
// turned into speech text by AtodeKiku's own rules (links read as their labels, no images, code or table syntax),
// then cut into sentences so that the first one can play while the rest are synthesized.
import {
  getSpeakableChunkText,
  hasSpeakableChunkText
} from "../vendor/atodekiku/src/entities/tts/text/ttsText"

export type ArticleText = { title: string; body: string }

/** A sentence longer than this is cut at a comma, so that no one sentence holds up the next for long. */
export const maxSentenceLength = 80

// A sentence ends at 。！？!? and any closing brackets after them; what is left of a line is a sentence too.
const sentencePattern = /[^。！？!?]+(?:[。！？!?]+[」』）)]*|$)|[。！？!?]+[」』）)]*/g

export const toSentences = (article: ArticleText): string[] => toLines(article).flat()

/** The sentences of each line that has any; the title is the first line. */
export const toLines = (article: ArticleText): string[][] =>
  [article.title, getSpeakableChunkText(article.body)]
    .flatMap((text) => text.split("\n"))
    .map(splitLine)
    .filter((sentences) => sentences.length > 0)

export function splitLine(line: string): string[] {
  return (line.match(sentencePattern) ?? [])
    .flatMap(splitLongSentence)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence !== "" && hasSpeakableChunkText(sentence))
}

function splitLongSentence(sentence: string): string[] {
  const parts: string[] = []
  let rest = sentence
  while (rest.length > maxSentenceLength) {
    const head = rest.slice(0, maxSentenceLength)
    const cut = Math.max(head.lastIndexOf("、"), head.lastIndexOf("，"), head.lastIndexOf(" "))
    const end = cut > 0 ? cut + 1 : maxSentenceLength
    parts.push(rest.slice(0, end))
    rest = rest.slice(end)
  }
  return [...parts, rest]
}
