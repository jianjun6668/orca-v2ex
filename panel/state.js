export const $ = (id) => document.getElementById(id);
export const request = (name, input) => orca.plugin.request(name, input);

export const ME_TABS = new Set(["notifications", "mine", "bookmarks"]);
const VALID_TABS = [
  "hot",
  "latest",
  "node",
  "bookmarks",
  "mine",
  "notifications",
  "search",
];

const savedTab = (() => {
  try {
    const t = localStorage.getItem("v2ex.tab");
    return VALID_TABS.includes(t) ? t : "hot";
  } catch {
    return "hot";
  }
})();

const savedNode = (() => {
  try {
    return localStorage.getItem("v2ex.node") || "programmer";
  } catch {
    return "programmer";
  }
})();

const savedMeSubTab = (() => {
  try {
    const t = localStorage.getItem("v2ex.meSubTab");
    return ME_TABS.has(t) ? t : "notifications";
  } catch {
    return "notifications";
  }
})();

export const state = {
  tab: savedTab,
  lastNonSearchTab: savedTab === "search" ? "hot" : savedTab,
  meSubTab: ME_TABS.has(savedTab) ? savedTab : savedMeSubTab,
  node: savedNode,
  nodePage: 1,
  nodeHasMore: false,
  nodesEditorOpen: false,
  nodeCatalog: [],
  nodeCategories: [],
  nodeCatalogCat: "hot",
  nodeCatalogQuery: "",
  mineSort: "active",
  nodes: [],
  items: [],
  notifications: [],
  notifSeenId: 0,
  unreadNotifCount: 0,
  search: {
    query: "",
    sort: "sumup",
    from: 0,
    total: 0,
    hasMore: false,
    items: [],
  },
  readIds: new Set(),
  bookmarkIds: new Set(),
  readProgress: {},
  auth: { loggedIn: false, member: null },
  selectedIndex: -1,
  listScrollTop: 0,
  activeTopicId: null,
  activeTopic: null,
  activeReplies: [],
  activeRepliesPage: 1,
  activeHasMoreReplies: false,
  activeLastReadFloor: 0,
  activeFurthestFloor: 0,
  activeBookmarked: false,
  loadingMoreList: false,
  loadingMoreReplies: false,
  onlyOp: false,
  progressTimer: null,
  listSeq: 0,
  detailSeq: 0,
};

export function persistNav() {
  try {
    localStorage.setItem("v2ex.tab", state.tab);
    localStorage.setItem("v2ex.meSubTab", state.meSubTab);
    localStorage.setItem("v2ex.node", state.node);
  } catch {}
}

export function formatRelative(unixSec) {
  if (!unixSec) return "";
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
  if (diff < 60) return "刚刚";
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)}d`;
  const d = new Date(unixSec * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function formatClock(ms) {
  const d = new Date(ms || Date.now());
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function formatCompactCount(num) {
  const n = Number(num) || 0;
  if (n >= 10000) return `${(n / 10000).toFixed(1).replace(/\.0$/, "")}万`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}千`;
  return String(n);
}

export function resolveV2exUrl(raw) {
  if (!raw) return null;
  try {
    const u = new URL(raw, "https://www.v2ex.com");
    if (u.protocol === "http:" || u.protocol === "https:") return u.href;
    return null;
  } catch {
    return null;
  }
}

export function openExternal(url) {
  const safe = resolveV2exUrl(url);
  if (!safe) return;
  orca.shell.openExternal(safe).catch(() => {});
}

export function extractTopicIdFromUrl(url) {
  const m = String(url || "").match(
    /^https:\/\/(?:www\.)?v2ex\.com\/t\/(\d+)/,
  );
  return m ? Number(m[1]) : null;
}
