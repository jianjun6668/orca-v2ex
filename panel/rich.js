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

const BASE64_TOKEN_RE = /(?<![A-Za-z0-9+/_=-])([A-Za-z0-9+/]{8,256}={0,2})(?![A-Za-z0-9+/_=-])/g;

export function tryDecodeBase64(token) {
  if (!token || token.length < 8 || token.length > 256) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(token)) return null;
  if (token.length % 4 === 1) return null;
  if (/^[0-9]+$/.test(token) || /^[0-9a-f]+$/i.test(token)) return null;
  const hasPad = token.endsWith("=");
  const hasSym = /[+/]/.test(token);
  const padded =
    token.length % 4 === 0 ? token : token + "=".repeat(4 - (token.length % 4));
  let decoded;
  try {
    const bytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
    decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
  const text = decoded.trim();
  if (text.length < 3) return null;
  if (/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\uFFFD]/.test(text)) return null;
  if (
    !/^[\x20-\x7E\u4e00-\u9fff\u3000-\u303f\uff00-\uffef\r\n\t]+$/.test(text)
  ) {
    return null;
  }
  if (!hasPad && !hasSym && token.length <= 12) {
    if (!/^[A-Za-z0-9_@.:/\-\u4e00-\u9fff\s]+$/.test(text)) return null;
  }
  return text;
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {}
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    ta.style.left = "-9999px";
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    if (ok) return true;
  } catch {}
  try {
    return Boolean(await request("clipboard.copy", { text }));
  } catch {
    return false;
  }
}

function buildTextFragment(rawText, { interceptTopics = false, onOpenTopic = null } = {}) {
  const text = String(rawText || "");
  BASE64_TOKEN_RE.lastIndex = 0;
  let match;
  let lastIdx = 0;
  let found = false;
  const frag = document.createDocumentFragment();

  while ((match = BASE64_TOKEN_RE.exec(text)) !== null) {
    const token = match[1];
    const decoded = tryDecodeBase64(token);
    if (!decoded) continue;
    found = true;
    if (match.index > lastIdx) {
      frag.append(document.createTextNode(text.slice(lastIdx, match.index)));
    }

    const span = document.createElement("span");
    span.className = "b64-token";
    span.textContent = token;
    span.dataset.tip = "Base64 · 点击解码并复制";
    span.tabIndex = 0;
    span.setAttribute("role", "button");

    const trigger = async (e) => {
      e.preventDefault();
      e.stopPropagation();
      span.textContent = decoded;
      span.classList.add("decoded");
      const ok = await copyText(decoded);
      span.dataset.tip = ok ? "已解码并复制" : "已解码（复制失败）";
      span.classList.add("copied");
      setTimeout(() => {
        if (!span.isConnected) return;
        span.classList.remove("copied");
        span.dataset.tip = "点击再次复制";
      }, 1400);
    };
    span.onclick = trigger;
    span.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") trigger(e);
    };

    frag.append(span);
    lastIdx = match.index + token.length;
  }

  if (!found) return document.createTextNode(text);
  if (lastIdx < text.length) {
    frag.append(document.createTextNode(text.slice(lastIdx)));
  }
  return frag;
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
    p.append(buildTextFragment(plainText, { interceptTopics, onOpenTopic }));
    container.append(p);
    return;
  }

  const doc = new DOMParser().parseFromString(html, "text/html");

  function convert(node, inPre = false) {
    if (node.nodeType === Node.TEXT_NODE) {
      return inPre
        ? document.createTextNode(node.textContent || "")
        : buildTextFragment(node.textContent || "", {
            interceptTopics,
            onOpenTopic,
          });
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

    const nextInPre = inPre || tag === "PRE";
    const frag = ALLOWED_TAGS.has(tag)
      ? document.createElement(
          tag.startsWith("H") ? "strong" : tag.toLowerCase(),
        )
      : document.createDocumentFragment();

    for (const child of node.childNodes) {
      const converted = convert(child, nextInPre);
      if (converted) frag.append(converted);
    }
    return frag;
  }

  for (const child of doc.body.childNodes) {
    const converted = convert(child, false);
    if (converted) container.append(converted);
  }
}
