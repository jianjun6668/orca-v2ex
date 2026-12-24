export const V2EX_BASE = "https://www.v2ex.com";
export const SOV2EX_SEARCH_URL = "https://www.sov2ex.com/api/search";
export const MAX_IMAGE_BYTES = 1_500_000;

export const PRESET_NODES = [
  { name: "programmer", title: "程序员" },
  { name: "create", title: "分享创造" },
  { name: "jobs", title: "酷工作" },
  { name: "qna", title: "问与答" },
  { name: "apple", title: "Apple" },
  { name: "career", title: "职场话题" },
  { name: "share", title: "分享发现" },
  { name: "gts", title: "全球工单系统" },
];

export const NODE_CATEGORIES = [
  { id: "hot", label: "热门" },
  { id: "tech", label: "技术" },
  { id: "creative", label: "创意职场" },
  { id: "apple", label: "Apple" },
  { id: "qna", label: "问答交易" },
  { id: "life", label: "生活城市" },
  { id: "play", label: "游戏好玩" },
  { id: "selected", label: "已选" },
];

const CATEGORY_MAP = {
  apple: new Set([
    "apple",
    "macos",
    "iphone",
    "ipad",
    "ios",
    "mbp",
    "macbook",
    "imac",
    "watch",
    "airpods",
    "visionos",
    "xcode",
    "swift",
    "idev",
  ]),
  creative: new Set([
    "create",
    "design",
    "ideas",
    "jobs",
    "career",
    "cv",
    "outsourcing",
    "startup",
    "indie",
    "freelance",
    "typography",
    "ui",
    "ux",
    "product",
    "marketing",
    "promote",
  ]),
  qna: new Set([
    "qna",
    "all4all",
    "deals",
    "exchange",
    "free",
    "share",
    "gts",
    "v2ex",
    "feedback",
    "in",
    "babel",
    "guide",
    "buy",
    "二手交易",
  ]),
  life: new Set([
    "life",
    "cn",
    "earth",
    "us",
    "jp",
    "uk",
    "beijing",
    "shanghai",
    "shenzhen",
    "hangzhou",
    "chengdu",
    "guangzhou",
    "wuhan",
    "nanjing",
    "suzhou",
    "xian",
    "chongqing",
    "travel",
    "car",
    "pet",
    "coffee",
    "music",
    "movie",
    "reading",
    "fit",
    "afterdark",
    "love",
    "invest",
    "creditcard",
  ]),
  play: new Set([
    "games",
    "consoles",
    "steam",
    "switch",
    "ps5",
    "ps4",
    "xbox",
    "3d",
    "acg",
    "pointless",
    "random",
    "chamber",
    "flamewar",
    "lol",
    "dota",
    "minecraft",
    "wow",
    "diablo3",
  ]),
  tech: new Set([
    "programming",
    "programmer",
    "python",
    "js",
    "javascript",
    "linux",
    "db",
    "cloud",
    "os",
    "editors",
    "hardware",
    "geek",
    "internet",
    "google",
    "computer",
    "ai",
    "openai",
    "claude",
    "llm",
    "nodejs",
    "go",
    "golang",
    "rust",
    "java",
    "php",
    "fe",
    "git",
    "docker",
    "k8s",
    "devops",
    "security",
    "android",
    "windows",
    "nas",
    "router",
    "bb",
    "dns",
    "server",
    "crypto",
    "btc",
    "eth",
    "vim",
    "vscode",
  ]),
};

export function classifyNode(raw) {
  const name = String(raw?.name ?? "").toLowerCase();
  const parent = String(raw?.parent_node_name ?? "").toLowerCase();
  for (const [cat, set] of Object.entries(CATEGORY_MAP)) {
    if (set.has(name) || (parent && set.has(parent))) return cat;
  }
  return "other";
}

export function check(condition, message) {
  if (!condition) throw new Error(message);
}

export function sanitizeNodeName(raw) {
  const name = String(raw ?? "").trim().toLowerCase();
  check(
    /^[a-z0-9_-]{1,64}$/.test(name),
    "节点标识仅支持字母、数字、下划线或连字符",
  );
  return name;
}

export function sanitizeUsername(raw) {
  const name = String(raw ?? "").trim();
  check(
    /^[a-zA-Z0-9_-]{1,64}$/.test(name),
    "无效的 V2EX 用户名",
  );
  return name;
}

export function sanitizeTopicId(raw) {
  const id = Number(raw);
  check(Number.isInteger(id) && id > 0, "无效的话题 ID");
  return id;
}

export function sanitizeToken(raw) {
  const token = String(raw ?? "").trim();
  check(
    token.length >= 16 && !/\s/.test(token),
    "请输入有效的 V2EX Personal Access Token",
  );
  return token;
}

export function normalizeSupplement(raw, index) {
  if (!raw || typeof raw !== "object") return null;
  return {
    id: Number(raw.id) || index + 1,
    index: index + 1,
    created: Number.isFinite(Number(raw.created)) ? Number(raw.created) : 0,
    content: typeof raw.content === "string" ? raw.content : "",
    contentRendered:
      typeof raw.content_rendered === "string" ? raw.content_rendered : "",
  };
}

export function normalizeTopic(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = Number(raw.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  const url =
    typeof raw.url === "string" && raw.url.startsWith("https://")
      ? raw.url
      : `${V2EX_BASE}/t/${id}`;
  const supplements = Array.isArray(raw.supplements)
    ? raw.supplements.map(normalizeSupplement).filter(Boolean)
    : [];
  return {
    id,
    title: String(raw.title ?? "").trim() || `话题 #${id}`,
    url,
    replies: Number.isFinite(Number(raw.replies)) ? Number(raw.replies) : 0,
    created: Number.isFinite(Number(raw.created)) ? Number(raw.created) : 0,
    lastTouched: Number.isFinite(Number(raw.last_touched))
      ? Number(raw.last_touched)
      : Number(raw.created) || 0,
    content: typeof raw.content === "string" ? raw.content : "",
    contentRendered:
      typeof raw.content_rendered === "string" ? raw.content_rendered : "",
    supplements,
    node: {
      name: String(raw.node?.name ?? ""),
      title: String(raw.node?.title ?? raw.node?.name ?? "未分类"),
    },
    member: {
      username: String(raw.member?.username ?? "匿名"),
    },
  };
}

export function normalizeTopicSummary(raw) {
  const topic = normalizeTopic(raw);
  if (!topic) return null;
  return {
    id: topic.id,
    title: topic.title,
    url: topic.url,
    replies: topic.replies,
    created: topic.created,
    lastTouched: topic.lastTouched,
    node: topic.node,
    member: topic.member,
  };
}

export function normalizeReply(raw, index, floorOffset = 0) {
  if (!raw || typeof raw !== "object") return null;
  return {
    id: Number(raw.id) || floorOffset + index + 1,
    floor: floorOffset + index + 1,
    created: Number.isFinite(Number(raw.created)) ? Number(raw.created) : 0,
    content: typeof raw.content === "string" ? raw.content : "",
    contentRendered:
      typeof raw.content_rendered === "string" ? raw.content_rendered : "",
    member: {
      username: String(raw.member?.username ?? "匿名"),
    },
  };
}

export function normalizeMember(raw) {
  if (!raw || typeof raw !== "object") return null;
  const username = String(raw.username ?? "").trim();
  if (!username) return null;
  return {
    id: Number(raw.id) || 0,
    username,
    url:
      typeof raw.url === "string" && raw.url.startsWith("https://")
        ? raw.url
        : `${V2EX_BASE}/member/${encodeURIComponent(username)}`,
    tagline: String(raw.tagline ?? "").trim(),
    created: Number.isFinite(Number(raw.created)) ? Number(raw.created) : 0,
  };
}

export function extractTopicIdFromText(htmlOrText) {
  const match = String(htmlOrText ?? "").match(/\/t\/(\d+)/);
  return match ? Number(match[1]) : null;
}

export function normalizeNotification(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = Number(raw.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  const textHtml = String(raw.text ?? "");
  const payload = String(raw.payload_rendered ?? raw.payload ?? "");
  const topicId =
    extractTopicIdFromText(textHtml) ??
    (Number.isInteger(Number(raw.source?.id)) ? Number(raw.source.id) : null);
  return {
    id,
    created: Number.isFinite(Number(raw.created)) ? Number(raw.created) : 0,
    textHtml,
    payload,
    topicId,
    member: {
      username: String(raw.member?.username ?? ""),
    },
  };
}

export async function requestJson(
  path,
  { fetchImpl = fetch, timeoutMs = 10000, method = "GET", token = "" } = {},
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers = {
    Accept: "application/json",
    "User-Agent": "orca-v2ex-plugin/0.2.0",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  try {
    const res = await fetchImpl(`${V2EX_BASE}${path}`, {
      method,
      headers,
      signal: controller.signal,
    });
    if (res.status === 401 || res.status === 403) {
      throw new Error("V2EX Token 无效或已过期，请重新登录");
    }
    if (res.status === 429) {
      throw new Error("V2EX 接口触发限流，请稍后再试");
    }
    if (res.status === 404) {
      throw new Error("未找到对应的 V2EX 节点或话题");
    }
    if (!res.ok) {
      throw new Error(`V2EX 接口请求失败（HTTP ${res.status}）`);
    }
    const text = await res.text();
    if (!text) return {};
    try {
      return JSON.parse(text);
    } catch {
      throw new Error("V2EX 返回数据格式异常，请稍后重试");
    }
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new Error("请求 V2EX 超时，请检查网络连接后重试");
    }
    if (err instanceof Error) throw err;
    throw new Error(String(err));
  } finally {
    clearTimeout(timer);
  }
}

export async function requestV2(path, options = {}) {
  check(options.token, "请先使用 V2EX Token 登录");
  const data = await requestJson(path, options);
  if (data && typeof data === "object" && "success" in data) {
    check(data.success, data.message || "V2EX API v2 请求失败");
    return data.result;
  }
  return data;
}

export async function fetchMember(token, options = {}) {
  const clean = sanitizeToken(token);
  const result = await requestV2("/api/v2/member", {
    ...options,
    token: clean,
  });
  const member = normalizeMember(result);
  check(member, "无法解析 V2EX 账号信息，请检查 Token");
  return member;
}

export async function fetchNotifications(token, page = 1, options = {}) {
  const clean = sanitizeToken(token);
  const p = Math.max(1, Number.parseInt(page, 10) || 1);
  const result = await requestV2(`/api/v2/notifications?p=${p}`, {
    ...options,
    token: clean,
  });
  check(Array.isArray(result), "提醒列表格式异常");
  return result.map(normalizeNotification).filter(Boolean);
}

export async function deleteNotification(token, notificationId, options = {}) {
  const clean = sanitizeToken(token);
  const id = sanitizeTopicId(notificationId);
  await requestV2(`/api/v2/notifications/${id}`, {
    ...options,
    method: "DELETE",
    token: clean,
  });
  return true;
}

export async function fetchFeed(tab, node, options = {}) {
  if (tab === "hot") {
    const data = await requestJson("/api/topics/hot.json", options);
    check(Array.isArray(data), "V2EX 列表数据格式异常");
    return data.map(normalizeTopicSummary).filter(Boolean);
  }
  if (tab === "latest") {
    const data = await requestJson("/api/topics/latest.json", options);
    check(Array.isArray(data), "V2EX 列表数据格式异常");
    return data.map(normalizeTopicSummary).filter(Boolean);
  }
  if (tab === "node") {
    const slug = sanitizeNodeName(node);
    const page = Math.max(1, Number.parseInt(options.page, 10) || 1);
    if (options.token) {
      try {
        const v2List = await requestV2(
          `/api/v2/nodes/${encodeURIComponent(slug)}/topics?p=${page}`,
          options,
        );
        if (Array.isArray(v2List)) {
          return v2List
            .map((raw) =>
              normalizeTopicSummary({
                ...raw,
                node: raw.node ?? { name: slug, title: slug },
              }),
            )
            .filter(Boolean);
        }
      } catch {
        if (page > 1) throw new Error("加载更多节点话题失败，请重试");
        // Fall back to v1 public endpoint for page 1 if v2 fails.
      }
    }
    const data = await requestJson(
      `/api/topics/show.json?node_name=${encodeURIComponent(slug)}`,
      options,
    );
    check(Array.isArray(data), "V2EX 列表数据格式异常");
    return data.map(normalizeTopicSummary).filter(Boolean);
  }
  throw new Error(`不支持的列表类型：${tab}`);
}

export function isSafePublicImageUrl(raw) {
  let url;
  try {
    url = new URL(String(raw ?? "").trim());
  } catch {
    return false;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.startsWith("127.") ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    host.startsWith("169.254.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    return false;
  }
  return true;
}

export async function fetchImageDataUrl(
  rawUrl,
  { fetchImpl = fetch, timeoutMs = 10000, maxBytes = MAX_IMAGE_BYTES } = {},
) {
  check(isSafePublicImageUrl(rawUrl), "不支持的图片地址");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(rawUrl, {
      headers: {
        Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      },
      redirect: "follow",
      signal: controller.signal,
    });
    check(res.ok, `图片加载失败（HTTP ${res.status}）`);
    const contentType = String(res.headers?.get?.("content-type") || "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    check(
      contentType.startsWith("image/") && contentType !== "image/svg+xml",
      "不支持的图片格式",
    );
    const contentLength = Number(res.headers?.get?.("content-length") || 0);
    check(!contentLength || contentLength <= maxBytes, "图片体积过大");
    const buf = Buffer.from(await res.arrayBuffer());
    check(buf.byteLength > 0 && buf.byteLength <= maxBytes, "图片体积过大");
    return {
      dataUrl: `data:${contentType};base64,${buf.toString("base64")}`,
      contentType,
      bytes: buf.byteLength,
    };
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new Error("图片加载超时");
    }
    if (err instanceof Error) throw err;
    throw new Error(String(err));
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchAllNodes(options = {}) {
  const data = await requestJson("/api/nodes/all.json", {
    timeoutMs: 15000,
    ...options,
  });
  check(Array.isArray(data), "节点目录格式异常");
  return data
    .filter((raw) => raw && typeof raw.name === "string" && raw.name.trim())
    .map((raw) => ({
      name: raw.name.trim().toLowerCase(),
      title: String(raw.title ?? raw.name).trim() || raw.name.trim(),
      topics: Number.isFinite(Number(raw.topics)) ? Number(raw.topics) : 0,
      category: classifyNode(raw),
    }))
    .sort((a, b) => b.topics - a.topics);
}

export async function fetchNodeInfo(nodeName, options = {}) {
  const slug = sanitizeNodeName(nodeName);
  const data = await requestJson(
    `/api/nodes/show.json?name=${encodeURIComponent(slug)}`,
    options,
  );
  check(
    data && typeof data === "object" && data.name,
    `未找到节点「${slug}」`,
  );
  return {
    name: String(data.name).toLowerCase(),
    title: String(data.title ?? data.name).trim() || slug,
  };
}

export async function fetchUserTopics(username, options = {}) {
  const name = sanitizeUsername(username);
  const data = await requestJson(
    `/api/topics/show.json?username=${encodeURIComponent(name)}`,
    options,
  );
  check(Array.isArray(data), "用户主题列表格式异常");
  return data.map(normalizeTopicSummary).filter(Boolean);
}

export async function fetchTopicRepliesPage(topicId, page = 1, options = {}) {
  const id = sanitizeTopicId(topicId);
  const p = Math.max(1, Number.parseInt(page, 10) || 1);
  const offset = (p - 1) * 20;
  const v2Replies = await requestV2(
    `/api/v2/topics/${id}/replies?p=${p}`,
    options,
  );
  check(Array.isArray(v2Replies), "回复列表格式异常");
  return v2Replies
    .map((raw, i) => normalizeReply(raw, i, offset))
    .filter(Boolean);
}

export async function fetchTopicDetail(topicId, options = {}) {
  const id = sanitizeTopicId(topicId);
  if (options.token) {
    try {
      const [v2Topic, v2Replies] = await Promise.all([
        requestV2(`/api/v2/topics/${id}`, options),
        requestV2(`/api/v2/topics/${id}/replies?p=1`, options),
      ]);
      const topic = normalizeTopic(v2Topic);
      if (topic) {
        const replies = Array.isArray(v2Replies)
          ? v2Replies.map((raw, i) => normalizeReply(raw, i, 0)).filter(Boolean)
          : [];
        const hasMoreReplies =
          replies.length > 0 && replies.length < topic.replies;
        return { topic, replies, repliesPage: 1, hasMoreReplies, apiVersion: 2 };
      }
    } catch {
      // Fall back to v1 public endpoints if v2 fails.
    }
  }
  const [topicData, repliesData] = await Promise.all([
    requestJson(`/api/topics/show.json?id=${id}`, options),
    requestJson(`/api/replies/show.json?topic_id=${id}`, options),
  ]);
  const rawTopic = Array.isArray(topicData) ? topicData[0] : topicData;
  const topic = normalizeTopic(rawTopic);
  check(topic, `未找到话题 #${id}`);
  const replies = Array.isArray(repliesData)
    ? repliesData.map((raw, i) => normalizeReply(raw, i, 0)).filter(Boolean)
    : [];
  return { topic, replies, repliesPage: 1, hasMoreReplies: false, apiVersion: 1 };
}

export function createTtlCache(ttlMs, now = () => Date.now()) {
  const map = new Map();
  return {
    get(key) {
      const entry = map.get(key);
      if (!entry) return null;
      if (now() >= entry.expiresAt) {
        map.delete(key);
        return null;
      }
      return entry;
    },
    set(key, value) {
      const updatedAt = now();
      const entry = { value, updatedAt, expiresAt: updatedAt + ttlMs };
      map.set(key, entry);
      return entry;
    },
    clear() {
      map.clear();
    },
  };
}

export function parseTimestampSec(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value > 1e12 ? Math.floor(value / 1000) : Math.floor(value);
  }
  if (typeof value === "string" && value.trim()) {
    const raw = value.trim();
    const iso =
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(raw) ? `${raw}Z` : raw;
    const ms = Date.parse(iso);
    if (Number.isFinite(ms)) return Math.floor(ms / 1000);
  }
  return 0;
}

export function normalizeSearchHit(hit) {
  const src = hit?._source ?? hit;
  if (!src || typeof src !== "object") return null;
  const id = Number(src.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  const created = parseTimestampSec(src.created);
  const rawContent = typeof src.content === "string" ? src.content.trim() : "";
  const excerpt = rawContent
    .replace(/\s+/g, " ")
    .slice(0, 120);
  return {
    id,
    title: String(src.title ?? "").trim() || `话题 #${id}`,
    url: `${V2EX_BASE}/t/${id}`,
    replies: Number.isFinite(Number(src.replies)) ? Number(src.replies) : 0,
    created,
    lastTouched: created,
    excerpt,
    node: {
      name: "",
      title: "",
    },
    member: {
      username: String(src.member ?? "匿名"),
    },
  };
}

export async function searchTopics(
  query,
  {
    sort = "sumup",
    from = 0,
    size = 20,
    fetchImpl = fetch,
    timeoutMs = 10000,
  } = {},
) {
  const q = String(query ?? "").trim();
  check(q.length > 0, "请输入搜索关键词");
  const normalizedSort = sort === "created" ? "created" : "sumup";
  const offset = Math.max(0, Number.parseInt(from, 10) || 0);
  const limit = Math.min(50, Math.max(1, Number.parseInt(size, 10) || 20));
  const params = new URLSearchParams({
    q,
    sort: normalizedSort,
    from: String(offset),
    size: String(limit),
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`${SOV2EX_SEARCH_URL}?${params.toString()}`, {
      headers: {
        Accept: "application/json",
        "User-Agent": "orca-v2ex-plugin/0.2.0",
      },
      signal: controller.signal,
    });
    if (res.status === 429) {
      throw new Error("搜索请求过于频繁，请稍后再试");
    }
    if (!res.ok) {
      throw new Error(`搜索服务请求失败（HTTP ${res.status}）`);
    }
    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error("搜索结果格式异常，请稍后重试");
    }
    const hits = Array.isArray(data?.hits) ? data.hits : [];
    const items = hits.map(normalizeSearchHit).filter(Boolean);
    const total = Number.isFinite(Number(data?.total))
      ? Number(data.total)
      : items.length;
    return {
      query: q,
      sort: normalizedSort,
      from: offset,
      size: limit,
      total,
      items,
      hasMore: offset + items.length < total && items.length > 0,
    };
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new Error("搜索请求超时，请检查网络后重试");
    }
    if (err instanceof Error) throw err;
    throw new Error(String(err));
  } finally {
    clearTimeout(timer);
  }
}
