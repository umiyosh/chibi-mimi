// The article to read, taken from a page by AtodeKiku's extraction. A site whose markup that extraction misreads has
// its page rearranged here first, so that vendor/atodekiku stays unmodified and other sites get AtodeKiku's result.
import {
  extractReadableArticle,
  type ReadableArticle,
  type ReadableArticleInput
} from "../vendor/atodekiku/src/entities/article/import/articleImport"

export function extractArticle({ html, sourceUrl }: ReadableArticleInput): ReadableArticle {
  return extractReadableArticle({ html: arrangePage({ html, sourceUrl }), sourceUrl })
}

/** The page's HTML as AtodeKiku's extraction gets it. */
export function arrangePage({ html, sourceUrl }: ReadableArticleInput): string {
  const { hostname } = new URL(sourceUrl)
  if (hostname === "gigazine.net" || hostname.endsWith(".gigazine.net"))
    return isolateGigazineBody(html)
  if (hostname === "zenn.dev") return tidyZennPage(html)
  return html
}

/**
 * Zenn writes the notes and warnings of a body as <aside class="msg">, and Readability drops every <aside>. Their
 * paragraphs, lists and tables take the note's place in the body; its "!" sign goes. Other asides are left as they are.
 * The icon in Zenn's own link for editing the article on GitHub makes Readability keep it as the last paragraph. It
 * goes, but only outside the body (.znc), where the author cannot have written it.
 */
function tidyZennPage(html: string): string {
  const page = new DOMParser().parseFromString(html, "text/html")
  const notes = page.querySelectorAll(".znc aside.msg > .msg-content")
  const editLinks = page.querySelector(".znc")
    ? [...page.querySelectorAll("a")].filter(isZennEditLink)
    : []
  if (!notes.length && !editLinks.length) return html
  notes.forEach((content) => content.parentElement?.replaceWith(...content.childNodes))
  editLinks.forEach((link) => link.remove())
  return page.documentElement.outerHTML
}

function isZennEditLink(link: HTMLAnchorElement): boolean {
  return (
    !link.closest(".znc") &&
    link.textContent?.trim() === "GitHubで編集を提案" &&
    /^https:\/\/github\.com\//.test(link.getAttribute("href") ?? "")
  )
}

/**
 * GIGAZINE puts several paragraphs in one <p>, separated by <br><br>. Readability turns such a <p> into a <div>, and
 * drops a <div> when more than 20% of its text is links, which many of these are. One <p> per paragraph is kept.
 */
function isolateGigazineBody(html: string): string {
  const page = new DOMParser().parseFromString(html, "text/html")
  const body = page.querySelector("#article .cntimage")
  if (!body) return html
  // The date comes before the title here, and a title that is not the first block would be read twice.
  const title = body.querySelector("h1")
  if (title) body.prepend(title)
  body.querySelectorAll(":scope > p").forEach(splitAtBlankLines)
  // An <article>, because the body as a whole can be over that 20% too.
  const article = page.createElement("article")
  article.append(...body.childNodes)
  page.body.replaceChildren(article)
  return page.documentElement.outerHTML
}

function splitAtBlankLines(paragraph: Element) {
  let part = paragraph.cloneNode(false) as Element
  let gap: Node[] = []
  for (const node of [...paragraph.childNodes]) {
    if (node.nodeName === "BR" || (node.nodeType === Node.TEXT_NODE && !node.textContent?.trim())) {
      gap.push(node)
      continue
    }
    if (gap.filter((it) => it.nodeName === "BR").length > 1) {
      paragraph.before(part)
      part = paragraph.cloneNode(false) as Element
    } else {
      part.append(...gap)
    }
    gap = []
    part.append(node)
  }
  paragraph.replaceWith(part)
}
