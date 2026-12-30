// What of the article's page the user can see, and scrolling to the rest of it.

/** The window of the article's tab. */
export type View = Window & typeof globalThis

/** Whether scrolling can bring the element's text to the user's eyes. Text for screen readers sits in a 1-pixel box. */
export function isShown(view: View, element: Element) {
  if (!element.checkVisibility({ checkVisibilityCSS: true })) return false
  for (let box: Element | null = element; box; box = box.parentElement) {
    const { width, height } = box.getBoundingClientRect()
    if ((width <= 1 || height <= 1) && view.getComputedStyle(box).overflow !== "visible")
      return false
  }
  return true
}

/** The element that scrolls the text, and the part of the window that the text shows in. */
function scrollerOf(view: View, range: Range) {
  const { document: page } = view
  const root = page.scrollingElement!
  let scroller = range.startContainer.parentElement!
  // Scrolling set on <body> alone is the window's.
  const isWindow = (it: Element) =>
    it === root ||
    it === page.documentElement ||
    (it === page.body && view.getComputedStyle(page.documentElement).overflowY === "visible")
  while (
    !isWindow(scroller) &&
    !(
      /auto|scroll/.test(view.getComputedStyle(scroller).overflowY) &&
      scroller.scrollHeight > scroller.clientHeight
    )
  ) {
    scroller = scroller.parentElement!
  }
  if (isWindow(scroller)) return { scroller: root, top: 0, bottom: view.innerHeight }
  const box = scroller.getBoundingClientRect()
  return {
    scroller,
    top: Math.max(box.top, 0),
    bottom: Math.min(box.bottom, view.innerHeight)
  }
}

/** For each line of the text, whether it is on the screen, not scrolled out or under a fixed header or banner. */
export const linesInView = (view: View, ranges: Range[]) =>
  ranges.flatMap((range) => {
    const element = range.startContainer.parentElement!
    return [...range.getClientRects()].map((box) => {
      const top = view.document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      return top !== null && (top.contains(element) || element.contains(top))
    })
  })

/** Brings the text to the upper third of its view. At once: a slow scroll could still be under way at the next
 *  sentence, which would then seem to follow one that is not on the screen. */
export function scrollTo(view: View, range: Range) {
  const { scroller, top, bottom } = scrollerOf(view, range)
  scroller.scrollBy({
    top: range.getBoundingClientRect().top - top - (bottom - top) / 3,
    behavior: "instant"
  })
}
