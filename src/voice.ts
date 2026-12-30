// The voices of chibi-tts that the popup offers, and the one the user chose.
//
// The choice is kept in localStorage, which the extension's pages share and which, unlike chrome.storage, takes no
// permission.

/** What chibi-tts calls them. static/popup.html has the names that the user sees. */
export const voices = ["mio", "yamato"] as const
export type Voice = (typeof voices)[number]

const key = "voice"

/** The voice chosen last; mio before any choice, or where a later version no longer has the chosen one. */
export function chosenVoice(): Voice {
  const kept = localStorage.getItem(key)
  return voices.find((voice) => voice === kept) ?? "mio"
}

export function keepVoice(voice: Voice) {
  localStorage.setItem(key, voice)
}
