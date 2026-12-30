import { Readability } from "@mozilla/readability";
import { markTableCellAlignments, tableToMarkdown } from "./articleImportTable";

export type ReadableArticleInput = {
  html: string;
  sourceUrl: string;
};

export type ReadableArticle = {
  title: string;
  body: string;
  sourceUrl: string;
  excerpt?: string;
  siteName?: string;
  byline?: string;
  publishedTime?: string;
};

const minimumArticleBodyLength = 40;
// `table` を含めることで、セル内の `<p>` などは top-level block から外れ、表の変換側が
// まとめて面倒を見る（同じ内容が二重に出ない）。
const readableBlockSelector =
  "h1,h2,h3,h4,h5,h6,p,ul,ol,li,pre,blockquote,figure,img,figcaption,table";
const markdownDecorationsPattern =
  /(^#{1,6}\s+|^>\s*|^[-*+]\s+|^\d+[.)]\s+|\*\*|\*|`|\[|\]\([^)]+\))/g;
const markdownHttpImageOnlyPattern = /^!\[[^\]\n]*\]\(https?:\/\/[^)\s]+\)$/;

export function extractReadableArticle(
  input: ReadableArticleInput,
): ReadableArticle {
  const document = new DOMParser().parseFromString(input.html, "text/html");
  applyDocumentBase(document, input.sourceUrl);
  markTableCellAlignments(document);
  const article = new Readability(document.cloneNode(true) as Document, {
    charThreshold: minimumArticleBodyLength,
  }).parse();

  if (!article) {
    throw new Error("本文を抽出できませんでした。");
  }

  const content = article.content ?? "";
  const title = chooseArticleTitle(article.title ?? "", content, document);
  const body = readableHtmlToText(content, title, input.sourceUrl);
  if (body.length < minimumArticleBodyLength) {
    throw new Error("本文を抽出できませんでした。");
  }

  return {
    title,
    body,
    sourceUrl: input.sourceUrl,
    excerpt: normalizeOptionalText(article.excerpt),
    siteName: normalizeOptionalText(article.siteName),
    byline: normalizeOptionalText(article.byline),
    publishedTime: normalizeOptionalText(article.publishedTime),
  };
}

function applyDocumentBase(document: Document, sourceUrl: string) {
  if (document.head.querySelector("base[href]")) {
    return;
  }

  const base = document.createElement("base");
  base.setAttribute("href", sourceUrl);
  document.head.prepend(base);
}

function chooseArticleTitle(
  readabilityTitle: string,
  content: string,
  originalDocument: Document,
): string {
  const document = new DOMParser().parseFromString(content, "text/html");
  const headingTitle = normalizeText(
    document.body.querySelector("h1")?.textContent ?? "",
  );
  const originalHeadingTitle = normalizeText(
    originalDocument.body.querySelector("h1")?.textContent ?? "",
  );

  return (
    headingTitle ||
    originalHeadingTitle ||
    normalizeText(readabilityTitle) ||
    "無題の記事"
  );
}

function readableHtmlToText(
  html: string,
  title: string,
  sourceUrl: string,
): string {
  const document = new DOMParser().parseFromString(html, "text/html");
  const titleText = normalizeText(title);
  const blocks = Array.from(
    document.body.querySelectorAll(readableBlockSelector),
  )
    .filter(isTopLevelReadableBlock)
    .map((element) => readableBlockToMarkdown(element, sourceUrl))
    .filter(Boolean);
  const uniqueBlocks = removeLeadingTitle(
    dedupeAdjacentBlocks(blocks),
    titleText,
  );
  const body =
    uniqueBlocks.length > 0
      ? uniqueBlocks.join("\n\n")
      : normalizeText(document.body.textContent ?? "");

  return body;
}

function isTopLevelReadableBlock(element: Element): boolean {
  let parent = element.parentElement;
  while (parent && parent !== element.ownerDocument.body) {
    if (parent.matches(readableBlockSelector)) {
      return false;
    }
    parent = parent.parentElement;
  }

  return true;
}

function readableBlockToMarkdown(element: Element, sourceUrl: string): string {
  const tagName = element.tagName.toLowerCase();

  if (tagName === "figure") {
    return figureToMarkdown(element, sourceUrl);
  }

  if (tagName === "img") {
    return imageToMarkdown(element, sourceUrl);
  }

  if (tagName === "pre") {
    const code = normalizePreformattedText(element.textContent ?? "");
    return code ? ["```", code, "```"].join("\n") : "";
  }

  if (tagName === "ul" || tagName === "ol") {
    return listToMarkdown(element, sourceUrl);
  }

  if (tagName === "table") {
    return tableToMarkdown(element, (cell) =>
      normalizeText(inlineMarkdown(cell, sourceUrl)),
    );
  }

  const text = normalizeText(inlineMarkdown(element, sourceUrl));
  if (!text) {
    return "";
  }

  if (/^h[1-6]$/.test(tagName)) {
    const depth = Math.min(Number(tagName.slice(1)), 3);
    return `${"#".repeat(depth)} ${text}`;
  }

  if (tagName === "li") {
    return `${listItemPrefix(element)} ${text}`;
  }

  if (tagName === "blockquote") {
    return text
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n");
  }

  if (tagName === "figcaption") {
    return `*${text}*`;
  }

  return text;
}

function listToMarkdown(
  element: Element,
  sourceUrl: string,
  depth = 0,
): string {
  return Array.from(element.children)
    .filter((child) => child.tagName.toLowerCase() === "li")
    .flatMap((item) => listItemToMarkdownLines(item, sourceUrl, depth))
    .join("\n");
}

function listItemToMarkdownLines(
  element: Element,
  sourceUrl: string,
  depth: number,
): string[] {
  const directText = normalizeText(
    Array.from(element.childNodes)
      .filter((child) => !isListElement(child))
      .map((child) => inlineMarkdown(child, sourceUrl))
      .join(""),
  );
  const indent = "  ".repeat(depth);
  const nestedLines = Array.from(element.children)
    .filter((child) => isListElement(child))
    .map((child) => listToMarkdown(child, sourceUrl, depth + 1))
    .filter(Boolean)
    .flatMap((block) => block.split("\n"));

  if (!directText) {
    return nestedLines;
  }

  return [`${indent}${listItemPrefix(element)} ${directText}`, ...nestedLines];
}

function isListElement(node: Node): node is Element {
  return (
    node instanceof Element &&
    (node.tagName.toLowerCase() === "ul" || node.tagName.toLowerCase() === "ol")
  );
}

function inlineMarkdown(node: Node, sourceUrl: string): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent ?? "";
  }

  if (!(node instanceof Element)) {
    return "";
  }

  const tagName = node.tagName.toLowerCase();
  if (tagName === "br") {
    return "\n";
  }

  if (tagName === "img") {
    return imageToMarkdown(node, sourceUrl);
  }

  const text = Array.from(node.childNodes)
    .map((child) => inlineMarkdown(child, sourceUrl))
    .join("");
  const normalized = normalizeText(text);
  if (!normalized) {
    return "";
  }

  if (tagName === "strong" || tagName === "b") {
    return `**${normalized}**`;
  }

  if (tagName === "em" || tagName === "i" || tagName === "cite") {
    return `*${normalized}*`;
  }

  if (tagName === "code") {
    return `\`${normalized.replace(/`/g, "'")}\``;
  }

  if (tagName === "a") {
    const href = node.getAttribute("href");
    const resolvedHref = resolveHttpUrl(href, sourceUrl);
    if (
      !resolvedHref ||
      normalized === resolvedHref ||
      markdownHttpImageOnlyPattern.test(normalized)
    ) {
      return normalized;
    }

    return `[${normalized.replace(/]/g, "\\]")}](${resolvedHref})`;
  }

  return text;
}

function figureToMarkdown(element: Element, sourceUrl: string): string {
  const blocks = Array.from(element.children)
    .map((child) => {
      const tagName = child.tagName.toLowerCase();
      if (tagName === "figcaption") {
        const caption = normalizeText(inlineMarkdown(child, sourceUrl));
        return caption ? `*${caption}*` : "";
      }

      if (tagName === "img") {
        return imageToMarkdown(child, sourceUrl);
      }

      return readableBlockToMarkdown(child, sourceUrl);
    })
    .filter(Boolean);

  return dedupeAdjacentBlocks(blocks).join("\n\n");
}

function imageToMarkdown(element: Element, sourceUrl: string): string {
  const src = resolveImageUrl(element, sourceUrl);
  if (!src) {
    return "";
  }

  const alt = normalizeImageAlt(element.getAttribute("alt") ?? "");
  return `![${alt}](${src})`;
}

function resolveImageUrl(element: Element, sourceUrl: string): string | null {
  const candidate =
    element.getAttribute("src") ||
    element.getAttribute("data-src") ||
    element.getAttribute("data-original") ||
    firstSrcsetCandidate(element.getAttribute("srcset"));

  return resolveHttpUrl(candidate, sourceUrl);
}

function firstSrcsetCandidate(srcset: string | null): string | null {
  return srcset?.split(",")[0]?.trim().split(/\s+/)[0] ?? null;
}

function normalizeImageAlt(text: string): string {
  return normalizeText(text).replace(/]/g, "\\]");
}

function listItemPrefix(element: Element): string {
  const parent = element.parentElement;
  if (!parent || parent.tagName.toLowerCase() !== "ol") {
    return "-";
  }

  const siblings = Array.from(parent.children).filter(
    (child) => child.tagName.toLowerCase() === "li",
  );
  const start = Number(parent.getAttribute("start") ?? "1");
  const index = siblings.indexOf(element);

  return `${Number.isFinite(start) ? start + Math.max(index, 0) : index + 1}.`;
}

function resolveHttpUrl(
  href: string | null | undefined,
  sourceUrl: string,
): string | null {
  if (!href) {
    return null;
  }

  try {
    const url = new URL(href, sourceUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }

    return url.toString();
  } catch {
    return null;
  }
}

function removeLeadingTitle(blocks: string[], title: string): string[] {
  if (!title || stripMarkdownDecorations(blocks[0] ?? "") !== title) {
    return blocks;
  }

  return blocks.slice(1);
}

function dedupeAdjacentBlocks(blocks: string[]): string[] {
  const deduped: string[] = [];
  for (const block of blocks) {
    if (deduped[deduped.length - 1] !== block) {
      deduped.push(block);
    }
  }

  return deduped;
}

function normalizeOptionalText(
  text: string | null | undefined,
): string | undefined {
  const normalized = normalizeText(text ?? "");
  return normalized || undefined;
}

function normalizeText(text: string): string {
  return text
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizePreformattedText(text: string): string {
  return text
    .replace(/\u00a0/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function stripMarkdownDecorations(text: string): string {
  return normalizeText(text.replace(markdownDecorationsPattern, ""));
}
