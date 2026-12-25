import {
  $,
  ME_TABS,
  formatClock,
  formatRelative,
  openExternal,
  persistNav,
  request,
  state,
} from "./state.js";
import {
  bindLightboxEvents,
  closeLightbox,
  renderRichContent,
} from "./rich.js";
import { createNodesController } from "./nodes.js";
import { createDetailController } from "./detail.js";

const nodesCtrl = createNodesController({ loadFeed, renderTabs });
const detailCtrl = createDetailController({ loadFeed, renderList });

function renderAuth() {
  const { loggedIn, member } = state.auth;
  $("profile-label").textContent = loggedIn
    ? `@${member?.username || "已登录"}`
    : "个人";
  const toggle = $("auth-toggle");
  toggle.textContent = loggedIn ? "账号" : "登录";
  toggle.classList.toggle("active", loggedIn);
  $("auth-logged-out").hidden = loggedIn;
  $("auth-logged-in").hidden = !loggedIn;
  if (loggedIn) {
    const parts = [member?.username ? `@${member.username}` : "已登录"];
    if (member?.tagline) parts.push(member.tagline);
    $("auth-user-label").textContent = parts.join(" · ");
  }
}

function showAuthMsg(text) {
  const el = $("auth-msg");
  el.textContent = text || "";
  el.hidden = !text;
}

function updateNotifBadge(count) {
  const n = Math.max(0, Number(count) || 0);
  state.unreadNotifCount = n;
  const text = n > 99 ? "99+" : String(n);
  for (const id of ["notif-badge", "sub-notif-badge"]) {
    const badge = $(id);
    if (!badge) continue;
    badge.textContent = text;
    badge.hidden = n <= 0;
  }
}

async function checkUnreadNotifications() {
  if (!state.auth.loggedIn) {
    updateNotifBadge(0);
    return;
  }
  try {
    const res = await request("notifications.check", {});
    updateNotifBadge(res?.unreadCount || 0);
  } catch {}
}

async function loadAuthStatus() {
  try {
    const res = await request("auth.status", {});
    state.auth = {
      loggedIn: Boolean(res?.loggedIn),
      member: res?.member || null,
    };
    if (Array.isArray(res?.nodes) && res.nodes.length) {
      state.nodes = res.nodes;
    }
  } catch {
    state.auth = { loggedIn: false, member: null };
  }
  renderAuth();
  nodesCtrl.renderNodePills();
  checkUnreadNotifications();
}

function renderTabs() {
  const isMe = ME_TABS.has(state.tab);
  document.querySelectorAll("[data-primary]").forEach((el) => {
    const key = el.dataset.primary;
    const active = key === "me" ? isMe : key === state.tab;
    el.classList.toggle("active", active);
    el.setAttribute("aria-selected", String(active));
  });
  document.querySelectorAll("[data-me-tab]").forEach((el) => {
    const active = el.dataset.meTab === state.tab;
    el.classList.toggle("active", active);
    el.setAttribute("aria-selected", String(active));
  });
  $("search-toggle").classList.toggle("active", state.tab === "search");
  $("feed-bar").hidden = !(
    state.tab === "hot" ||
    state.tab === "latest" ||
    state.tab === "node"
  );
  $("me-bar").hidden = !isMe;
  $("mine-tools").hidden = !(state.tab === "mine" && state.auth.loggedIn);
  if (!isMe) $("auth-drawer").hidden = true;
  $("nodes-edit-btn").classList.toggle("active", state.nodesEditorOpen);
  $("nodes-overlay").hidden = !state.nodesEditorOpen;
  $("search-bar").hidden = state.tab !== "search";
  document.querySelectorAll("[data-sort]").forEach((el) => {
    el.classList.toggle("active", el.dataset.sort === state.search.sort);
  });
  document.querySelectorAll("[data-mine-sort]").forEach((el) => {
    el.classList.toggle("active", el.dataset.mineSort === state.mineSort);
  });
}

function renderNotifications() {
  const list = $("topic-list");
  const empty = $("list-empty");
  list.replaceChildren();
  empty.replaceChildren();

  if (!state.auth.loggedIn) {
    empty.hidden = false;
    const msg = document.createElement("span");
    msg.textContent = "登录后可查看 V2EX 提醒，并自动启用 API v2。";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-bordered";
    btn.textContent = "使用 Token 登录";
    btn.onclick = () => {
      $("auth-drawer").hidden = false;
      $("token-input").focus();
    };
    empty.append(msg, btn);
    return;
  }

  if (!state.notifications.length) {
    empty.hidden = false;
    empty.textContent = "暂无提醒";
    return;
  }
  empty.hidden = true;

  for (const n of state.notifications) {
    const li = document.createElement("li");
    li.className = "notif-item" + (n.topicId ? " clickable" : "");

    const head = document.createElement("div");
    head.className = "notif-head";
    renderRichContent(head, n.textHtml, "", {
      interceptTopics: true,
      onOpenTopic: detailCtrl.openTopic,
    });
    li.append(head);

    if (n.payload) {
      const payload = document.createElement("div");
      payload.className = "notif-payload";
      renderRichContent(payload, n.payload, n.payload, {
        interceptTopics: true,
        onOpenTopic: detailCtrl.openTopic,
      });
      li.append(payload);
    }

    const foot = document.createElement("div");
    foot.className = "notif-foot";

    const time = document.createElement("span");
    time.textContent = formatRelative(n.created);
    foot.append(time);

    if (state.notifSeenId > 0 && n.id > state.notifSeenId) {
      const tag = document.createElement("span");
      tag.className = "op-tag";
      tag.textContent = "新";
      time.append(tag);
    }

    const actions = document.createElement("div");
    actions.className = "actions";

    if (n.topicId) {
      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "btn";
      openBtn.textContent = "查看话题";
      openBtn.onclick = () => detailCtrl.openTopic(n.topicId);
      actions.append(openBtn);
    }

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn";
    delBtn.textContent = "忽略";
    delBtn.onclick = async () => {
      delBtn.disabled = true;
      try {
        await request("notifications.delete", { id: n.id });
        state.notifications = state.notifications.filter(
          (item) => item.id !== n.id,
        );
        renderNotifications();
        setStatus("已更新", `${state.notifications.length}`);
      } catch (err) {
        $("list-error-text").textContent = err?.message || String(err);
        $("list-error").hidden = false;
        delBtn.disabled = false;
      }
    };
    actions.append(delBtn);

    foot.append(actions);
    li.append(foot);
    list.append(li);
  }
}

function renderList() {
  if (state.tab === "notifications") {
    $("load-more-wrap").hidden = true;
    renderNotifications();
    return;
  }
  const list = $("topic-list");
  const empty = $("list-empty");
  list.replaceChildren();
  empty.replaceChildren();

  const sourceItems =
    state.tab === "search" ? state.search.items : state.items;
  const canLoadMore =
    (state.tab === "search" && state.search.hasMore) ||
    (state.tab === "node" && state.nodeHasMore);
  const showFooter =
    canLoadMore ||
    (sourceItems.length > 0 &&
      (state.tab === "search" || state.tab === "node"));
  $("load-more-wrap").hidden = !showFooter;
  $("load-more-btn").disabled = !canLoadMore || state.loadingMoreList;
  $("load-more-btn").textContent = state.loadingMoreList
    ? "正在加载更多…"
    : canLoadMore
      ? "下滑加载更多"
      : "已加载全部";
  $("search-total").textContent =
    state.tab === "search" && state.search.query
      ? `共 ${state.search.total} 条`
      : "";

  if (!sourceItems.length) {
    empty.hidden = false;
    if (state.tab === "mine" && !state.auth.loggedIn) {
      const msg = document.createElement("span");
      msg.textContent = "登录后可查看自己发布的帖子及新回复增量。";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-bordered";
      btn.textContent = "使用 Token 登录";
      btn.onclick = () => {
        $("auth-drawer").hidden = false;
        $("token-input").focus();
      };
      empty.append(msg, btn);
      return;
    }
    if (state.tab === "bookmarks") {
      empty.textContent = "暂无收藏";
    } else if (state.tab === "mine") {
      empty.textContent = "暂未查到发布的主题";
    } else if (state.tab === "search") {
      empty.textContent = state.search.query
        ? `未找到与「${state.search.query}」相关的话题`
        : "输入关键词搜索 V2EX 全站话题";
    } else {
      empty.textContent = "暂无内容";
    }
    return;
  }
  empty.hidden = true;

  sourceItems.forEach((item, index) => {
    const li = document.createElement("li");
    li.className =
      "topic-item" +
      (state.readIds.has(item.id) ? " read" : "") +
      (state.selectedIndex === index ? " selected" : "");
    li.tabIndex = 0;

    const title = document.createElement("div");
    title.className = "topic-title";
    title.textContent = item.title;
    li.append(title);

    if (state.tab === "search" && item.excerpt) {
      const excerpt = document.createElement("div");
      excerpt.className = "topic-excerpt";
      excerpt.textContent = item.excerpt;
      li.append(excerpt);
    }

    const meta = document.createElement("div");
    meta.className = "topic-meta";

    const left = document.createElement("div");
    left.className = "meta-left";
    left.textContent = [
      item.node?.title || item.node?.name || "",
      item.member?.username || "匿名",
      formatRelative(item.lastTouched || item.created),
    ]
      .filter(Boolean)
      .join(" · ");

    const right = document.createElement("div");
    right.className = "meta-right";
    const prog = state.readProgress[String(item.id)];
    const totalRep = item.replies ?? 0;
    const prevSeen = prog
      ? Math.max(Number(prog.floor) || 0, Number(prog.repliesCount) || 0)
      : 0;
    const delta = prog && totalRep > prevSeen ? totalRep - prevSeen : 0;
    right.textContent =
      (state.bookmarkIds.has(item.id) ? "已藏 · " : "") +
      `${totalRep}` +
      (delta > 0 ? ` (+${delta})` : "");

    meta.append(left, right);
    li.append(meta);

    const open = () => detailCtrl.openTopic(item.id);
    li.onclick = open;
    li.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open();
      }
    };
    list.append(li);
  });
}

function setRefreshDisabled(disabled) {
  document.querySelectorAll("[data-refresh]").forEach((btn) => {
    btn.disabled = disabled;
  });
}

function setStatus(text, count = "") {
  $("status-text").textContent = text;
  $("status-count").textContent = count ? `${count} 条` : "";
}

async function runSearch({ append = false, force = false } = {}) {
  const q = state.search.query.trim();
  renderTabs();
  $("list-error").hidden = true;
  if (!q) {
    state.search.items = [];
    state.search.total = 0;
    state.search.hasMore = false;
    renderList();
    setStatus("搜索就绪", "");
    return;
  }
  if (append && (state.loadingMoreList || !state.search.hasMore)) return;
  const seq = ++state.listSeq;
  const from = append ? state.search.items.length : 0;
  if (append) state.loadingMoreList = true;
  setRefreshDisabled(true);
  $("search-submit").disabled = true;
  $("load-more-btn").disabled = true;
  if (append) $("load-more-btn").textContent = "正在加载更多…";
  setStatus(append ? "加载更多…" : "搜索中…", "");
  if (!append && !state.search.items.length) {
    $("list-empty").hidden = false;
    $("list-empty").textContent = "正在搜索…";
  }
  try {
    const res = await request("search", {
      query: q,
      sort: state.search.sort,
      from,
      force,
    });
    if (seq !== state.listSeq) return;
    state.readIds = new Set(res.readIds || []);
    state.bookmarkIds = new Set(res.bookmarkIds || []);
    if (res.readProgress) state.readProgress = res.readProgress;
    state.search.total = res.total || 0;
    state.search.hasMore = Boolean(res.hasMore);
    state.search.from = res.from || 0;
    state.search.items = append
      ? [...state.search.items, ...(res.items || [])]
      : res.items || [];
    state.loadingMoreList = false;
    renderList();
    const label = res.cached ? "缓存" : "已搜索";
    setStatus(
      `${label} ${formatClock(res.updatedAt)}`,
      `${state.search.items.length}/${state.search.total}`,
    );
  } catch (err) {
    if (seq !== state.listSeq) return;
    state.loadingMoreList = false;
    $("list-error-text").textContent = err?.message || String(err);
    $("list-error").hidden = false;
    setStatus("搜索失败", "");
  } finally {
    if (seq === state.listSeq) {
      state.loadingMoreList = false;
      setRefreshDisabled(false);
      $("search-submit").disabled = false;
      renderList();
      requestAnimationFrame(maybeAutoLoadList);
    }
  }
}

async function loadFeed(force = false, { append = false } = {}) {
  if (state.tab === "search") {
    await runSearch({ append, force });
    return;
  }
  if (append && (state.loadingMoreList || !state.nodeHasMore)) return;
  const seq = ++state.listSeq;
  if (append) state.loadingMoreList = true;
  renderTabs();
  nodesCtrl.renderNodePills();
  $("list-error").hidden = true;
  setRefreshDisabled(true);
  $("load-more-btn").disabled = true;
  if (append) $("load-more-btn").textContent = "正在加载更多…";
  setStatus(append ? "加载更多…" : "加载中…", "");

  if (state.tab === "mine") {
    if (!state.auth.loggedIn) {
      state.items = [];
      state.loadingMoreList = false;
      renderList();
      setStatus("未登录", "");
      setRefreshDisabled(false);
      return;
    }
    try {
      const res = await request("mine.topics", {
        sort: state.mineSort,
        force,
      });
      if (seq !== state.listSeq) return;
      state.items = res.items || [];
      state.selectedIndex = -1;
      state.readIds = new Set(res.readIds || []);
      state.bookmarkIds = new Set(res.bookmarkIds || []);
      if (res.readProgress) state.readProgress = res.readProgress;
      renderList();
      const label = res.cached ? "缓存" : "已更新";
      setStatus(
        `${label} ${formatClock(res.updatedAt)}`,
        `${state.items.length}`,
      );
    } catch (err) {
      if (seq !== state.listSeq) return;
      $("list-error-text").textContent = err?.message || String(err);
      $("list-error").hidden = false;
      setStatus("加载失败", "");
    } finally {
      if (seq === state.listSeq) {
        state.loadingMoreList = false;
        setRefreshDisabled(false);
        renderList();
      }
    }
    return;
  }

  if (state.tab === "notifications") {
    if (!state.auth.loggedIn) {
      state.loadingMoreList = false;
      renderNotifications();
      setStatus("未登录", "");
      setRefreshDisabled(false);
      return;
    }
    try {
      const res = await request("notifications.list", { force });
      if (seq !== state.listSeq) return;
      state.notifications = res.items || [];
      state.notifSeenId = Number(res.seenId) || 0;
      updateNotifBadge(0);
      renderNotifications();
      const label = res.cached ? "缓存" : "已更新";
      setStatus(
        `${label} ${formatClock(res.updatedAt)}`,
        `${state.notifications.length}`,
      );
    } catch (err) {
      if (seq !== state.listSeq) return;
      $("list-error-text").textContent = err?.message || String(err);
      $("list-error").hidden = false;
      setStatus("加载失败", "");
    } finally {
      if (seq === state.listSeq) {
        state.loadingMoreList = false;
        setRefreshDisabled(false);
      }
    }
    return;
  }

  if (!append && !state.items.length) {
    $("list-empty").hidden = false;
    $("list-empty").textContent = "加载中…";
  }

  const nextPage = state.tab === "node" && append ? state.nodePage + 1 : 1;

  try {
    const res = await request("feed", {
      tab: state.tab,
      node: state.node,
      page: nextPage,
      force,
    });
    if (seq !== state.listSeq) return;
    state.nodes = res.nodes || state.nodes;
    state.nodePage = res.page || 1;
    state.nodeHasMore = Boolean(res.hasMore);
    if (append) {
      const seen = new Set(state.items.map((x) => x.id));
      const extra = (res.items || []).filter((x) => !seen.has(x.id));
      state.items = [...state.items, ...extra];
      if (!extra.length) state.nodeHasMore = false;
    } else {
      state.items = res.items || [];
      state.selectedIndex = -1;
    }
    state.readIds = new Set(res.readIds || []);
    state.bookmarkIds = new Set(res.bookmarkIds || []);
    if (res.readProgress) state.readProgress = res.readProgress;
    nodesCtrl.renderNodePills();
    renderList();
    const label = res.cached ? "缓存" : "已更新";
    const prefix =
      state.tab === "node"
        ? `${state.nodes.find((n) => n.name === state.node)?.title || state.node} · `
        : "";
    setStatus(
      `${prefix}${label} ${formatClock(res.updatedAt)}`,
      `${state.items.length}`,
    );
  } catch (err) {
    if (seq !== state.listSeq) return;
    $("list-error-text").textContent = err?.message || String(err);
    $("list-error").hidden = false;
    setStatus("加载失败", "");
  } finally {
    if (seq === state.listSeq) {
      state.loadingMoreList = false;
      setRefreshDisabled(false);
      renderList();
      requestAnimationFrame(maybeAutoLoadList);
    }
  }
}

function maybeAutoLoadList() {
  if (
    state.activeTopicId !== null ||
    state.loadingMoreList ||
    state.nodesEditorOpen
  ) {
    return;
  }
  const el = $("list-scroll");
  if (!el || el.clientHeight <= 0) return;
  const remain = el.scrollHeight - el.scrollTop - el.clientHeight;
  if (remain > 180) return;
  if (state.tab === "search" && state.search.hasMore && state.search.query) {
    runSearch({ append: true });
  } else if (state.tab === "node" && state.nodeHasMore) {
    loadFeed(false, { append: true });
  }
}

function switchTab(next) {
  if (next === state.tab) return;
  if (state.tab !== "search") state.lastNonSearchTab = state.tab;
  state.tab = next;
  if (ME_TABS.has(next)) state.meSubTab = next;
  state.selectedIndex = -1;
  persistNav();
  if (next !== "search") state.items = [];
  $("list-scroll").scrollTop = 0;
  loadFeed(false);
  if (next === "search") {
    $("search-input").focus();
  }
}

// Bind list, search, auth, and global events
bindLightboxEvents();
nodesCtrl.bindNodesEvents();
detailCtrl.bindDetailEvents();

$("list-scroll").addEventListener("scroll", maybeAutoLoadList, {
  passive: true,
});
window.addEventListener("resize", () => {
  maybeAutoLoadList();
  detailCtrl.maybeAutoLoadReplies();
});

if (typeof IntersectionObserver === "function") {
  const listObs = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) maybeAutoLoadList();
    },
    { root: $("list-scroll"), rootMargin: "180px" },
  );
  listObs.observe($("load-more-wrap"));
}

document.querySelectorAll("[data-primary]").forEach((el) => {
  el.onclick = () => {
    const key = el.dataset.primary;
    if (key === "me") {
      const target =
        !ME_TABS.has(state.tab) && state.unreadNotifCount > 0
          ? "notifications"
          : state.meSubTab;
      switchTab(target);
    } else {
      switchTab(key);
    }
  };
});

document.querySelectorAll("[data-me-tab]").forEach((el) => {
  el.onclick = () => switchTab(el.dataset.meTab);
});

$("search-toggle").onclick = () => {
  if (state.tab === "search") {
    switchTab(state.lastNonSearchTab || "hot");
  } else {
    switchTab("search");
  }
};

$("search-form").onsubmit = (e) => {
  e.preventDefault();
  state.search.query = $("search-input").value.trim();
  $("list-scroll").scrollTop = 0;
  runSearch({ append: false, force: false });
};

document.querySelectorAll("[data-sort]").forEach((el) => {
  el.onclick = () => {
    const next = el.dataset.sort;
    if (next === state.search.sort) return;
    state.search.sort = next;
    renderTabs();
    if (state.search.query) {
      $("list-scroll").scrollTop = 0;
      runSearch({ append: false, force: false });
    }
  };
});

document.querySelectorAll("[data-mine-sort]").forEach((el) => {
  el.onclick = () => {
    const next = el.dataset.mineSort;
    if (next === state.mineSort) return;
    state.mineSort = next;
    renderTabs();
    loadFeed(false);
  };
});

$("new-topic-btn").onclick = () => openExternal("https://www.v2ex.com/new");
$("all-my-topics-btn").onclick = () => {
  const u = state.auth.member?.username;
  if (u) {
    openExternal(
      `https://www.v2ex.com/member/${encodeURIComponent(u)}/topics`,
    );
  }
};

$("load-more-btn").onclick = () => {
  if (state.tab === "search") runSearch({ append: true });
  else if (state.tab === "node") loadFeed(false, { append: true });
};

$("auth-toggle").onclick = () => {
  const drawer = $("auth-drawer");
  drawer.hidden = !drawer.hidden;
  showAuthMsg("");
  if (!drawer.hidden && !state.auth.loggedIn) {
    $("token-input").focus();
  }
};

$("open-token-page").onclick = () =>
  openExternal("https://www.v2ex.com/settings/tokens");

$("open-profile").onclick = () => {
  if (state.auth.member?.url) openExternal(state.auth.member.url);
};

$("login-form").onsubmit = async (e) => {
  e.preventDefault();
  const token = $("token-input").value.trim();
  if (!token) {
    showAuthMsg("请先粘贴 Personal Access Token");
    return;
  }
  $("login-submit").disabled = true;
  showAuthMsg("正在验证 Token…");
  try {
    state.auth = await request("auth.login", { token });
    $("token-input").value = "";
    renderAuth();
    showAuthMsg("");
    $("auth-drawer").hidden = true;
    checkUnreadNotifications();
    loadFeed(true);
  } catch (err) {
    showAuthMsg(err?.message || String(err));
  } finally {
    $("login-submit").disabled = false;
  }
};

$("logout-btn").onclick = async () => {
  $("logout-btn").disabled = true;
  try {
    state.auth = await request("auth.logout", {});
    state.notifications = [];
    updateNotifBadge(0);
    renderAuth();
    showAuthMsg("");
    $("auth-drawer").hidden = true;
    loadFeed(true);
  } catch (err) {
    showAuthMsg(err?.message || String(err));
  } finally {
    $("logout-btn").disabled = false;
  }
};

document.querySelectorAll("[data-refresh]").forEach((btn) => {
  btn.onclick = () => loadFeed(true);
});
$("list-retry").onclick = () => loadFeed(true);

document.addEventListener("keydown", (e) => {
  const tag = (e.target?.tagName || "").toUpperCase();
  const typing = tag === "INPUT" || tag === "TEXTAREA";

  if (e.key === "Escape") {
    if (!$("img-lightbox").hidden) {
      e.preventDefault();
      closeLightbox();
    } else if (state.activeTopicId !== null) {
      e.preventDefault();
      detailCtrl.backToList();
    } else if (!$("auth-drawer").hidden) {
      e.preventDefault();
      $("auth-drawer").hidden = true;
    } else if (state.nodesEditorOpen) {
      e.preventDefault();
      nodesCtrl.closeNodesEditor();
    } else if (state.tab === "search") {
      e.preventDefault();
      switchTab(state.lastNonSearchTab || "hot");
    }
    return;
  }

  if (typing || e.metaKey || e.ctrlKey || e.altKey) return;

  if (e.key === "/") {
    e.preventDefault();
    if (state.activeTopicId !== null) detailCtrl.backToList();
    switchTab("search");
    $("search-input").focus();
    return;
  }

  if (e.key === "r") {
    e.preventDefault();
    if (state.activeTopicId !== null) {
      detailCtrl.openTopic(state.activeTopicId, true);
    } else {
      loadFeed(true);
    }
    return;
  }

  if (e.key === "[" || e.key === "]") {
    if (state.activeTopicId !== null) return;
    const channels = [
      { tab: "hot", node: "" },
      { tab: "latest", node: "" },
      ...state.nodes.map((n) => ({ tab: "node", node: n.name })),
    ];
    const curIdx = channels.findIndex((c) =>
      c.tab === "node"
        ? state.tab === "node" && state.node === c.node
        : state.tab === c.tab,
    );
    const delta = e.key === "]" ? 1 : -1;
    const nextIdx =
      curIdx < 0 ? 0 : (curIdx + delta + channels.length) % channels.length;
    const target = channels[nextIdx];
    if (target) {
      e.preventDefault();
      if (state.tab !== "search") state.lastNonSearchTab = state.tab;
      state.tab = target.tab;
      if (target.node) state.node = target.node;
      state.selectedIndex = -1;
      state.items = [];
      persistNav();
      $("list-scroll").scrollTop = 0;
      loadFeed(false);
      requestAnimationFrame(() => {
        $("channel-strip")
          .querySelector(".tab.active")
          ?.scrollIntoView({ inline: "nearest", behavior: "smooth" });
      });
    }
    return;
  }

  if (state.activeTopicId !== null) return;
  const list = state.tab === "search" ? state.search.items : state.items;
  if (!list.length || state.tab === "notifications") return;

  if (e.key === "j" || e.key === "ArrowDown") {
    e.preventDefault();
    state.selectedIndex = Math.min(list.length - 1, state.selectedIndex + 1);
    renderList();
    const row = $("topic-list").children[state.selectedIndex];
    row?.scrollIntoView({ block: "nearest" });
  } else if (e.key === "k" || e.key === "ArrowUp") {
    e.preventDefault();
    state.selectedIndex = Math.max(0, state.selectedIndex - 1);
    renderList();
    const row = $("topic-list").children[state.selectedIndex];
    row?.scrollIntoView({ block: "nearest" });
  } else if (e.key === "Enter" && state.selectedIndex >= 0) {
    const item = list[state.selectedIndex];
    if (item) {
      e.preventDefault();
      detailCtrl.openTopic(item.id);
    }
  }
});

orca.plugin.on("notifications.badge", (payload) => {
  if (state.tab === "notifications" && state.activeTopicId === null) return;
  updateNotifBadge(payload?.unreadCount || 0);
});

orca.plugin.on("refresh", () => {
  if (state.activeTopicId) detailCtrl.openTopic(state.activeTopicId, true);
  else loadFeed(true);
});

loadAuthStatus().then(() => loadFeed(false));
