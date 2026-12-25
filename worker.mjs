import { spawn } from "node:child_process";
import {
  NODE_CATEGORIES,
  PRESET_NODES,
  createTtlCache,
  deleteNotification,
  fetchAllNodes,
  fetchFeed,
  fetchImageDataUrl,
  fetchMember,
  fetchNodeInfo,
  fetchNotifications,
  fetchTopicDetail,
  fetchTopicRepliesPage,
  fetchUserTopics,
  normalizeTopicSummary,
  sanitizeNodeName,
  sanitizeToken,
  sanitizeTopicId,
  searchTopics,
} from "./core.mjs";

const FEED_TTL_MS = 60_000;
const TOPIC_TTL_MS = 120_000;
const NOTIF_TTL_MS = 30_000;
const MAX_READ_IDS = 300;
const MAX_BOOKMARKS = 200;
const KEY_READ = "v2ex.readIds";
const KEY_BOOKMARKS = "v2ex.bookmarks";
const KEY_MEMBER = "v2ex.member";
const KEY_PROGRESS = "v2ex.readProgress";
const KEY_SEEN_NOTIF = "v2ex.seenNotifId";
const KEY_CUSTOM_NODES = "v2ex.customNodes";
const KEY_SELECTED_NODES = "v2ex.selectedNodes";
const KEY_ALL_NODES_CACHE = "v2ex.allNodesCache";
const ALL_NODES_TTL_MS = 86_400_000;
const SECRET_PAT = "v2ex.pat";
const POLL_NOTIF_MS = 180_000;

export default function activate(orca) {
  const feedCache = createTtlCache(FEED_TTL_MS);
  const topicCache = createTtlCache(TOPIC_TTL_MS);
  const notifCache = createTtlCache(NOTIF_TTL_MS);
  const searchCache = createTtlCache(FEED_TTL_MS);
  const imageCache = createTtlCache(600_000);
  const imageCacheKeys = [];

  async function readJson(key, fallback) {
    try {
      const value = await orca.storage.get(key);
      return value ?? fallback;
    } catch {
      return fallback;
    }
  }

  async function writeJson(key, value) {
    try {
      await orca.storage.set(key, value);
    } catch {
      // Storage unavailable; degrade gracefully.
    }
  }

  async function readToken() {
    try {
      const value = await orca.secrets.get(SECRET_PAT);
      return typeof value === "string" ? value.trim() : "";
    } catch {
      return "";
    }
  }

  async function getReadIds() {
    const raw = await readJson(KEY_READ, []);
    return Array.isArray(raw) ? raw.filter((n) => Number.isInteger(n)) : [];
  }

  async function markRead(topicId) {
    const ids = await getReadIds();
    const next = [topicId, ...ids.filter((id) => id !== topicId)].slice(
      0,
      MAX_READ_IDS,
    );
    await writeJson(KEY_READ, next);
    return next;
  }

  async function getBookmarks() {
    const raw = await readJson(KEY_BOOKMARKS, []);
    return Array.isArray(raw) ? raw.filter((item) => item && item.id) : [];
  }

  let allNodesMem = null;

  async function getSelectedNodes() {
    const saved = await readJson(KEY_SELECTED_NODES, null);
    if (Array.isArray(saved) && saved.length > 0) {
      return saved
        .filter((item) => item && item.name)
        .map((item) => ({
          name: String(item.name).toLowerCase(),
          title: String(item.title || item.name),
        }));
    }
    const legacy = await readJson(KEY_CUSTOM_NODES, []);
    const presetNames = new Set(PRESET_NODES.map((n) => n.name));
    const extra = Array.isArray(legacy)
      ? legacy
          .filter((item) => item && item.name && !presetNames.has(String(item.name).toLowerCase()))
          .map((item) => ({
            name: String(item.name).toLowerCase(),
            title: String(item.title || item.name),
          }))
      : [];
    return [...PRESET_NODES, ...extra];
  }

  async function saveSelectedNodes(list) {
    const seen = new Set();
    const clean = [];
    for (const item of Array.isArray(list) ? list : []) {
      if (!item?.name) continue;
      let slug;
      try {
        slug = sanitizeNodeName(item.name);
      } catch {
        continue;
      }
      if (seen.has(slug)) continue;
      seen.add(slug);
      clean.push({
        name: slug,
        title: String(item.title || slug).trim() || slug,
      });
      if (clean.length >= 60) break;
    }
    const finalNodes = clean.length ? clean : [...PRESET_NODES];
    await writeJson(KEY_SELECTED_NODES, finalNodes);
    return finalNodes;
  }

  async function getCatalogNodes(force = false) {
    const now = Date.now();
    if (!force && allNodesMem && now - allNodesMem.updatedAt < ALL_NODES_TTL_MS) {
      return allNodesMem.items;
    }
    if (!force) {
      const cached = await readJson(KEY_ALL_NODES_CACHE, null);
      if (
        cached &&
        Array.isArray(cached.items) &&
        cached.items.length > 0 &&
        now - (cached.updatedAt || 0) < ALL_NODES_TTL_MS
      ) {
        allNodesMem = cached;
        return cached.items;
      }
    }
    const items = await fetchAllNodes();
    allNodesMem = { items, updatedAt: now };
    await writeJson(KEY_ALL_NODES_CACHE, allNodesMem);
    return items;
  }

  async function getProgressMap() {
    const raw = await readJson(KEY_PROGRESS, {});
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  }

  async function saveProgress(topicId, floor, repliesCount) {
    const map = await getProgressMap();
    const key = String(topicId);
    const prev = map[key] || { floor: 0, repliesCount: 0, updatedAt: 0 };
    const nextFloor = Math.max(
      Number(prev.floor) || 0,
      Math.max(0, Number.parseInt(floor, 10) || 0),
    );
    const nextReplies = Math.max(
      Number(prev.repliesCount) || 0,
      Math.max(0, Number.parseInt(repliesCount, 10) || 0),
      nextFloor,
    );
    map[key] = {
      floor: nextFloor,
      repliesCount: nextReplies,
      updatedAt: Date.now(),
    };
    const entries = Object.entries(map);
    if (entries.length > MAX_READ_IDS) {
      entries.sort((a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0));
      const trimmed = Object.fromEntries(entries.slice(0, MAX_READ_IDS));
      await writeJson(KEY_PROGRESS, trimmed);
      return trimmed[key];
    }
    await writeJson(KEY_PROGRESS, map);
    return map[key];
  }

  async function getAuthStatus(verify = false) {
    const token = await readToken();
    if (!token) {
      return { loggedIn: false, member: null };
    }
    let member = await readJson(KEY_MEMBER, null);
    if (verify || !member?.username) {
      try {
        member = await fetchMember(token);
        await writeJson(KEY_MEMBER, member);
      } catch {
        // Keep logged-in flag true if network failed; UI can retry or re-login.
      }
    }
    return { loggedIn: true, member };
  }

  async function getSeenNotifId() {
    const raw = await readJson(KEY_SEEN_NOTIF, 0);
    return Number.isInteger(raw) && raw > 0 ? raw : 0;
  }

  async function setSeenNotifId(id) {
    const num = Number.parseInt(id, 10) || 0;
    if (num <= 0) return getSeenNotifId();
    const prev = await getSeenNotifId();
    const next = Math.max(prev, num);
    await writeJson(KEY_SEEN_NOTIF, next);
    return next;
  }

  async function computeUnread(items) {
    const seenId = await getSeenNotifId();
    const latestId = items.reduce((max, n) => Math.max(max, n.id || 0), 0);
    const unreadCount = seenId
      ? items.filter((n) => (n.id || 0) > seenId).length
      : items.length;
    return { seenId, latestId, unreadCount };
  }

  async function checkNotificationsQuietly(force = false) {
    const token = await readToken();
    if (!token) {
      return { loggedIn: false, unreadCount: 0, totalCount: 0, latestId: 0 };
    }
    let items;
    if (!force) {
      const hit = notifCache.get("p1");
      if (hit) items = hit.value;
    }
    if (!items) {
      items = await fetchNotifications(token, 1);
      notifCache.set("p1", items);
    }
    const { unreadCount, latestId } = await computeUnread(items);
    return {
      loggedIn: true,
      unreadCount,
      totalCount: items.length,
      latestId,
    };
  }

  const pollTimer = setInterval(() => {
    checkNotificationsQuietly(true)
      .then((res) => {
        if (res.loggedIn) {
          orca.panels.post("notifications.badge", {
            unreadCount: res.unreadCount,
            totalCount: res.totalCount,
          });
        }
      })
      .catch(() => {});
  }, POLL_NOTIF_MS);
  pollTimer.unref?.();

  orca.commands.register("refresh", async () => {
    feedCache.clear();
    topicCache.clear();
    notifCache.clear();
    searchCache.clear();
    orca.panels.post("refresh", { at: Date.now() });
    return "已刷新 V2EX 缓存";
  });

  orca.panels.handle("search", async (input = {}) => {
    const query = String(input?.query ?? "").trim();
    const sort = input?.sort === "created" ? "created" : "sumup";
    const from = Math.max(0, Number.parseInt(input?.from, 10) || 0);
    const force = Boolean(input?.force);
    const [readIds, bookmarks, readProgress] = await Promise.all([
      getReadIds(),
      getBookmarks(),
      getProgressMap(),
    ]);
    const bookmarkIds = bookmarks.map((b) => b.id);
    const cacheKey = `${sort}:${from}:${query.toLowerCase()}`;

    if (!force) {
      const hit = searchCache.get(cacheKey);
      if (hit) {
        return {
          ...hit.value,
          updatedAt: hit.updatedAt,
          cached: true,
          readIds,
          bookmarkIds,
          readProgress,
        };
      }
    }

    const result = await searchTopics(query, { sort, from, size: 20 });
    const entry = searchCache.set(cacheKey, result);
    return {
      ...entry.value,
      updatedAt: entry.updatedAt,
      cached: false,
      readIds,
      bookmarkIds,
      readProgress,
    };
  });

  orca.panels.handle("auth.status", async (input = {}) => {
    const [status, nodes] = await Promise.all([
      getAuthStatus(Boolean(input?.verify)),
      getSelectedNodes(),
    ]);
    return { ...status, nodes };
  });

  orca.panels.handle("auth.login", async (input = {}) => {
    const token = sanitizeToken(input?.token);
    const member = await fetchMember(token);
    await orca.secrets.set(SECRET_PAT, token);
    await writeJson(KEY_MEMBER, member);
    feedCache.clear();
    topicCache.clear();
    notifCache.clear();
    return { loggedIn: true, member };
  });

  orca.panels.handle("auth.logout", async () => {
    try {
      await orca.secrets.delete(SECRET_PAT);
    } catch {
      // Ignore if secret was already absent.
    }
    await writeJson(KEY_MEMBER, null);
    feedCache.clear();
    topicCache.clear();
    notifCache.clear();
    orca.panels.post("notifications.badge", { unreadCount: 0, totalCount: 0 });
    return { loggedIn: false, member: null };
  });

  orca.panels.handle("notifications.check", async (input = {}) => {
    return checkNotificationsQuietly(Boolean(input?.force));
  });

  orca.panels.handle("notifications.list", async (input = {}) => {
    const token = await readToken();
    if (!token) {
      return {
        loggedIn: false,
        items: [],
        seenId: 0,
        unreadCount: 0,
        updatedAt: Date.now(),
        cached: false,
      };
    }
    const force = Boolean(input?.force);
    let items;
    let updatedAt;
    let cached = false;

    if (!force) {
      const hit = notifCache.get("p1");
      if (hit) {
        items = hit.value;
        updatedAt = hit.updatedAt;
        cached = true;
      }
    }
    if (!items) {
      items = await fetchNotifications(token, 1);
      const entry = notifCache.set("p1", items);
      updatedAt = entry.updatedAt;
    }

    const { seenId, latestId, unreadCount } = await computeUnread(items);
    if (latestId > 0) {
      await setSeenNotifId(latestId);
      orca.panels.post("notifications.badge", {
        unreadCount: 0,
        totalCount: items.length,
      });
    }

    return {
      loggedIn: true,
      items,
      seenId,
      unreadCount,
      updatedAt,
      cached,
    };
  });

  orca.panels.handle("notifications.delete", async (input = {}) => {
    const token = await readToken();
    if (!token) throw new Error("请先登录");
    await deleteNotification(token, input?.id);
    notifCache.clear();
    return true;
  });

  orca.panels.handle("mine.topics", async (input = {}) => {
    const sort = input?.sort === "created" ? "created" : "active";
    const force = Boolean(input?.force);
    const [auth, readIds, bookmarks, readProgress] = await Promise.all([
      getAuthStatus(false),
      getReadIds(),
      getBookmarks(),
      getProgressMap(),
    ]);
    const bookmarkIds = bookmarks.map((b) => b.id);
    const username = auth.member?.username || "";
    if (!auth.loggedIn || !username) {
      return {
        loggedIn: false,
        username: "",
        sort,
        items: [],
        updatedAt: Date.now(),
        cached: false,
        readIds,
        bookmarkIds,
        readProgress,
      };
    }

    const cacheKey = `mine:${username.toLowerCase()}`;
    let rawItems;
    let updatedAt;
    let cached = false;

    if (!force) {
      const hit = feedCache.get(cacheKey);
      if (hit) {
        rawItems = hit.value;
        updatedAt = hit.updatedAt;
        cached = true;
      }
    }

    if (!rawItems) {
      rawItems = await fetchUserTopics(username);
      const entry = feedCache.set(cacheKey, rawItems);
      updatedAt = entry.updatedAt;
    }

    const items = [...rawItems].sort((a, b) =>
      sort === "created"
        ? (b.created || 0) - (a.created || 0)
        : (b.lastTouched || b.created || 0) - (a.lastTouched || a.created || 0),
    );

    return {
      loggedIn: true,
      username,
      sort,
      items,
      updatedAt,
      cached,
      readIds,
      bookmarkIds,
      readProgress,
    };
  });

  orca.panels.handle("nodes.catalog", async (input = {}) => {
    const [catalog, nodes] = await Promise.all([
      getCatalogNodes(Boolean(input?.force)),
      getSelectedNodes(),
    ]);
    return {
      categories: NODE_CATEGORIES,
      catalog,
      nodes,
    };
  });

  orca.panels.handle("nodes.save", async (input = {}) => {
    const nodes = await saveSelectedNodes(input?.nodes);
    return { nodes };
  });

  orca.panels.handle("nodes.reset", async () => {
    const nodes = await saveSelectedNodes(PRESET_NODES);
    return { nodes };
  });

  orca.panels.handle("image.fetch", async (input = {}) => {
    const url = String(input?.url ?? "").trim();
    const hit = imageCache.get(url);
    if (hit) return hit.value;
    const result = await fetchImageDataUrl(url);
    if (imageCacheKeys.length >= 24) {
      imageCache.clear();
      imageCacheKeys.length = 0;
    }
    imageCache.set(url, result);
    imageCacheKeys.push(url);
    return result;
  });

  orca.panels.handle("clipboard.copy", async (input = {}) => {
    const text = String(input?.text ?? "");
    if (!text) return false;
    const cmd =
      process.platform === "darwin"
        ? ["pbcopy", []]
        : process.platform === "win32"
          ? ["clip", []]
          : ["xclip", ["-selection", "clipboard"]];
    await new Promise((resolve, reject) => {
      const child = spawn(cmd[0], cmd[1], { stdio: ["pipe", "ignore", "ignore"] });
      child.on("error", reject);
      child.on("close", (code) =>
        code === 0 ? resolve() : reject(new Error(`clipboard exit ${code}`)),
      );
      child.stdin.end(text, "utf8");
    });
    return true;
  });

  orca.panels.handle("feed", async (input = {}) => {
    const tab = String(input?.tab || "hot");
    const force = Boolean(input?.force);
    const [readIds, bookmarks, token, readProgress, nodes] = await Promise.all([
      getReadIds(),
      getBookmarks(),
      readToken(),
      getProgressMap(),
      getSelectedNodes(),
    ]);
    const bookmarkIds = bookmarks.map((b) => b.id);

    if (tab === "bookmarks") {
      return {
        tab,
        node: "",
        nodes,
        items: bookmarks,
        updatedAt: Date.now(),
        cached: false,
        readIds,
        bookmarkIds,
        readProgress,
      };
    }

    const node =
      tab === "node" ? sanitizeNodeName(input?.node || "programmer") : "";
    const page =
      tab === "node" ? Math.max(1, Number.parseInt(input?.page, 10) || 1) : 1;
    const cacheKey =
      tab === "node"
        ? `node:${node}:p${page}:${token ? "v2" : "v1"}`
        : tab;

    if (!force) {
      const hit = feedCache.get(cacheKey);
      if (hit) {
        return {
          tab,
          node,
          page,
          hasMore: tab === "node" && Boolean(token) && hit.value.length >= 10,
          nodes,
          items: hit.value,
          updatedAt: hit.updatedAt,
          cached: true,
          readIds,
          bookmarkIds,
          readProgress,
        };
      }
    }

    const items = await fetchFeed(tab, node, { token, page });
    const entry = feedCache.set(cacheKey, items);
    return {
      tab,
      node,
      page,
      hasMore: tab === "node" && Boolean(token) && entry.value.length >= 10,
      nodes,
      items: entry.value,
      updatedAt: entry.updatedAt,
      cached: false,
      readIds,
      bookmarkIds,
      readProgress,
    };
  });

  orca.panels.handle("topic", async (input = {}) => {
    const id = sanitizeTopicId(input?.id);
    const force = Boolean(input?.force);
    const token = await readToken();
    const cacheKey = `topic:${id}:${token ? "v2" : "v1"}`;

    let data;
    let updatedAt;
    let cached = false;

    if (!force) {
      const hit = topicCache.get(cacheKey);
      if (hit) {
        data = hit.value;
        updatedAt = hit.updatedAt;
        cached = true;
      }
    }

    if (!data) {
      data = await fetchTopicDetail(id, { token });
      const entry = topicCache.set(cacheKey, data);
      updatedAt = entry.updatedAt;
    }

    const [, bookmarks, progressMap] = await Promise.all([
      markRead(id),
      getBookmarks(),
      getProgressMap(),
    ]);
    const bookmarked = bookmarks.some((b) => b.id === id);
    const prevProgress = progressMap[String(id)] || null;

    return {
      topic: data.topic,
      replies: data.replies,
      repliesPage: data.repliesPage ?? 1,
      hasMoreReplies: Boolean(data.hasMoreReplies),
      lastReadFloor: Number(prevProgress?.floor) || 0,
      updatedAt,
      cached,
      bookmarked,
    };
  });

  orca.panels.handle("topic.progress", async (input = {}) => {
    const id = sanitizeTopicId(input?.id);
    return saveProgress(id, input?.floor, input?.repliesCount);
  });

  orca.panels.handle("topic.replies", async (input = {}) => {
    const id = sanitizeTopicId(input?.id);
    const page = Math.max(1, Number.parseInt(input?.page, 10) || 1);
    const token = await readToken();
    const replies = await fetchTopicRepliesPage(id, page, { token });
    return {
      id,
      page,
      replies,
      hasMoreReplies: replies.length >= 10,
    };
  });

  orca.panels.handle("bookmark.toggle", async (input = {}) => {
    const summary = normalizeTopicSummary(input?.topic);
    if (!summary) throw new Error("无法收藏无效的话题");
    const bookmarks = await getBookmarks();
    const exists = bookmarks.some((b) => b.id === summary.id);
    const next = exists
      ? bookmarks.filter((b) => b.id !== summary.id)
      : [{ ...summary, savedAt: Date.now() }, ...bookmarks].slice(
          0,
          MAX_BOOKMARKS,
        );
    await writeJson(KEY_BOOKMARKS, next);
    return {
      bookmarked: !exists,
      bookmarkIds: next.map((b) => b.id),
    };
  });
}
