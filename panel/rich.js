import {
  $,
  extractTopicIdFromUrl,
  openExternal,
  request,
  resolveV2exUrl,
} from "./state.js";

const ALLOWED_TAGS = new Set([
  "P",
  "BR",
  "PRE",
  "CODE",
  "BLOCKQUOTE",
  "UL",
  "OL",
  "LI",
  "STRONG",
  "B",
  "EM",
  "I",
  "DEL",
  "S",
  "HR",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "DIV",
  "SPAN",
]);

let lightboxUrl = "";

export function openLightbox(dataUrl, originalUrl, host) {
  lightboxUrl = originalUrl || "";
  $("lightbox-img").src = dataUrl;
  $("lightbox-host").textContent = host || "图片预览";
  $("lightbox-stage").classList.remove("actual");
  $("lightbox-zoom").textContent = "原尺寸";
  $("img-lightbox").hidden = false;
}

export function closeLightbox() {
  $("img-lightbox").hidden = true;
  $("lightbox-img").removeAttribute("src");
  lightboxUrl = "";
}

export function bindLightboxEvents() {
  $("lightbox-close").onclick = closeLightbox;
  $("lightbox-open").onclick = () => {
    if (lightboxUrl) openExternal(lightboxUrl);
  };
  $("lightbox-zoom").onclick = () => {
    const stage = $("lightbox-stage");
    const isActual = stage.classList.toggle("actual");
    $("lightbox-zoom").textContent = isActual ? "适应窗口" : "原尺寸";
  };
  $("lightbox-stage").onclick = (e) => {
    if (e.target === $("lightbox-stage") || e.target === $("lightbox-img")) {
      closeLightbox();
    }
  };
}

export function renderRichContent(
  container,
  html,
  plainText,
  { interceptTopics = false, onOpenTopic = null } = {},
) {
  container.replaceChildren();
  if (!html && !plainText) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "（无正文）";
    container.append(empty);
    return;
  }
  if (!html) {
    const p = document.createElement("p");
    p.style.whiteSpace = "pre-wrap";
    p.textContent = plainText;
    container.append(p);
    return;
  }

  const doc = new DOMParser().parseFromString(html, "text/html");

  function convert(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      return document.createTextNode(node.textContent || "");
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const tag = node.tagName.toUpperCase();

    if (tag === "A") {
      const href = resolveV2exUrl(node.getAttribute("href"));
      const text = (node.textContent || "").trim() || href || "";
      if (!href) return document.createTextNode(text);
      const topicId = interceptTopics ? extractTopicIdFromUrl(href) : null;
      const a = document.createElement("a");
      a.className = "ext-link";
      a.textContent = text;
      a.href = "#";
      a.title = href;
      a.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (topicId && onOpenTopic) onOpenTopic(topicId);
        else openExternal(href);
      };
      return a;
    }

    if (tag === "IMG") {
      const src = resolveV2exUrl(node.getAttribute("src"));
      if (!src) return null;
      let host = "image";
      try {
        host = new URL(src).hostname.replace(/^www\./, "");
      } catch {}
      const wrap = document.createElement("div");
      wrap.className = "rich-img-wrap";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "img-chip";
      btn.textContent = `[加载图片: ${host}…]`;
      btn.title = src;
      btn.onclick = () => openExternal(src);
      wrap.append(btn);

      request("image.fetch", { url: src })
        .then((res) => {
          if (!wrap.isConnected || !res?.dataUrl) return;
          const img = document.createElement("img");
          img.className = "rich-img";
          img.src = res.dataUrl;
          img.alt = node.getAttribute("alt") || host;
          img.title = `点击放大查看 (${host})`;
          img.onclick = () => openLightbox(res.dataUrl, src, host);
          wrap.replaceChildren(img);
        })
        .catch(() => {
          if (!wrap.isConnected) return;
          btn.textContent = `[查看原图: ${host} ↗]`;
        });

      return wrap;
    }

    if (tag === "SCRIPT" || tag === "STYLE" || tag === "IFRAME") {
      return null;
    }

    const frag = ALLOWED_TAGS.has(tag)
      ? document.createElement(
          tag.startsWith("H") ? "strong" : tag.toLowerCase(),
        )
      : document.createDocumentFragment();

    for (const child of node.childNodes) {
      const converted = convert(child);
      if (converted) frag.append(converted);
    }
    return frag;
  }

  for (const child of doc.body.childNodes) {
    const converted = convert(child);
    if (converted) container.append(converted);
  }
}
