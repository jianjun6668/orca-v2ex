import {
  $,
  formatRelative,
  openExternal,
  request,
  state,
} from "./state.js";
import { renderRichContent } from "./rich.js";

export function createDetailController({ loadFeed, renderList }) {
  function updateBookmarkButton(bookmarked) {
    const btn = $("bookmark-btn");
    btn.classList.toggle("active", bookmarked);
    btn.textContent = bookmarked ? "已收藏" : "收藏";
  }

  function captureVisibleFloor() {
    if (state.activeTopicId === null || !state.activeTopic) return 0;
    const scroller = $("detail-scroll");
    const scrollerRect = scroller.getBoundingClientRect();
    const rows = $("detail-content").querySelectorAll(
      ".reply-row[data-floor]",
    );
    let maxFloor = state.activeFurthestFloor;
    for (const row of rows) {
      const rect = row.getBoundingClientRect();
      if (rect.top <= scrollerRect.bottom - 12) {
        const floor = Number(row.dataset.floor) || 0;
        if (floor > maxFloor) maxFloor = floor;
      }
    }
    state.activeFurthestFloor = maxFloor;
    return maxFloor;
  }

  function flushProgress() {
    if (state.progressTimer) {
      clearTimeout(state.progressTimer);
      state.progressTimer = null;
    }
    const id = state.activeTopicId;
    const topic = state.activeTopic;
    if (!id || !topic) return;
    const floor = captureVisibleFloor();
    const totalReplies = Math.max(
      topic.replies || 0,
      state.activeReplies.length,
    );
    const key = String(id);
    const prev = state.readProgress[key] || { floor: 0, repliesCount: 0 };
    const nextFloor = Math.max(Number(prev.floor) || 0, floor);
    const nextCount = Math.max(
      Number(prev.repliesCount) || 0,
      totalReplies,
      nextFloor,
    );
    state.readProgress[key] = {
      floor: nextFloor,
      repliesCount: nextCount,
      updatedAt: Date.now(),
    };
    request("topic.progress", {
      id,
      floor: nextFloor,
      repliesCount: nextCount,
    }).catch(() => {});
  }

  function scheduleProgressSave() {
    captureVisibleFloor();
    if (state.progressTimer) clearTimeout(state.progressTimer);
    state.progressTimer = setTimeout(flushProgress, 500);
  }

  async function jumpToFloor(targetFloor) {
    if (!state.activeTopic) return;
    const topic = state.activeTopic;
    const totalReplies = Math.max(
      topic.replies || 0,
      state.activeReplies.length,
    );
    while (
      state.activeHasMoreReplies &&
      state.activeReplies.length < targetFloor &&
      state.activeReplies.length < totalReplies
    ) {
      const nextPage = state.activeRepliesPage + 1;
      const res = await request("topic.replies", {
        id: topic.id,
        page: nextPage,
      });
      if (state.activeTopicId !== topic.id) return;
      const seen = new Set(state.activeReplies.map((x) => x.id));
      const extra = (res.replies || []).filter((x) => !seen.has(x.id));
      if (!extra.length) {
        state.activeHasMoreReplies = false;
        break;
      }
      state.activeReplies = [...state.activeReplies, ...extra];
      state.activeRepliesPage = res.page || nextPage;
      state.activeHasMoreReplies =
        Boolean(res.hasMoreReplies) &&
        state.activeReplies.length < totalReplies;
    }
    renderDetail();
    const el =
      $("detail-content").querySelector(
        `.reply-row[data-floor="${targetFloor}"]`,
      ) ||
      $("detail-content").querySelector(".new-divider") ||
      $("detail-content").querySelector(".reply-row:last-of-type");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function loadMoreReplies() {
    const topic = state.activeTopic;
    if (!topic || !state.activeHasMoreReplies || state.loadingMoreReplies) {
      return;
    }
    const totalReplies = Math.max(
      topic.replies || 0,
      state.activeReplies.length,
    );
    state.loadingMoreReplies = true;
    const statusBtn = $("replies-more-btn");
    if (statusBtn) {
      statusBtn.disabled = true;
      statusBtn.textContent = "正在加载更多回复…";
    }
    try {
      const nextPage = state.activeRepliesPage + 1;
      const res = await request("topic.replies", {
        id: topic.id,
        page: nextPage,
      });
      if (state.activeTopicId !== topic.id) return;
      const seen = new Set(state.activeReplies.map((x) => x.id));
      const extra = (res.replies || []).filter((x) => !seen.has(x.id));
      state.activeReplies = [...state.activeReplies, ...extra];
      state.activeRepliesPage = res.page || nextPage;
      state.activeHasMoreReplies =
        Boolean(res.hasMoreReplies) &&
        extra.length > 0 &&
        state.activeReplies.length < totalReplies;
      const prevTop = $("detail-scroll").scrollTop;
      state.loadingMoreReplies = false;
      renderDetail();
      $("detail-scroll").scrollTop = prevTop;
      requestAnimationFrame(maybeAutoLoadReplies);
    } catch (err) {
      state.loadingMoreReplies = false;
      if (state.activeTopicId !== topic.id) return;
      $("detail-error-text").textContent = err?.message || String(err);
      $("detail-error").hidden = false;
      if (statusBtn) {
        statusBtn.disabled = false;
        statusBtn.textContent = "加载失败，点击重试";
      }
    }
  }

  function renderDetail() {
    const wrap = $("detail-content");
    wrap.replaceChildren();
    const topic = state.activeTopic;
    if (!topic) return;
    const allReplies = state.activeReplies;
    const opName = topic.member?.username || "";
    const visibleReplies = state.onlyOp
      ? allReplies.filter((r) => r.member?.username === opName)
      : allReplies;
    const lastRead = state.activeLastReadFloor;
    const myUsername = state.auth.loggedIn
      ? state.auth.member?.username || ""
      : "";
    $("append-btn").hidden = !(myUsername && opName && myUsername === opName);
    updateBookmarkButton(Boolean(state.activeBookmarked));

    const h1 = document.createElement("h1");
    h1.className = "detail-title";
    h1.textContent = topic.title;
    wrap.append(h1);

    const meta = document.createElement("div");
    meta.className = "detail-meta";
    const totalReplies = Math.max(topic.replies || 0, allReplies.length);
    meta.textContent = [
      topic.node?.title || topic.node?.name || "v2ex",
      opName || "匿名",
      formatRelative(topic.created),
      `${totalReplies} 回复`,
    ]
      .filter(Boolean)
      .join(" · ");
    wrap.append(meta);

    const body = document.createElement("div");
    body.className = "rich";
    renderRichContent(body, topic.contentRendered, topic.content, {
      interceptTopics: true,
      onOpenTopic: openTopic,
    });
    wrap.append(body);

    if (Array.isArray(topic.supplements) && topic.supplements.length) {
      for (const sup of topic.supplements) {
        const box = document.createElement("div");
        box.className = "supplement-box";
        const sHead = document.createElement("div");
        sHead.className = "supplement-head";
        sHead.textContent = `第 ${sup.index} 条附言 · ${formatRelative(sup.created)}`;
        const sBody = document.createElement("div");
        sBody.className = "rich";
        renderRichContent(sBody, sup.contentRendered, sup.content, {
          interceptTopics: true,
          onOpenTopic: openTopic,
        });
        box.append(sHead, sBody);
        wrap.append(box);
      }
    }

    const head = document.createElement("div");
    head.className = "replies-head";
    const headText = document.createElement("span");
    headText.textContent = state.onlyOp
      ? `仅看楼主 (${visibleReplies.length}/${allReplies.length})`
      : allReplies.length < totalReplies
        ? `回复 (已加载 ${allReplies.length}/${totalReplies})`
        : `回复 (${allReplies.length})`;
    head.append(headText);

    const headActions = document.createElement("div");
    headActions.className = "actions";

    if (lastRead > 0 && !state.onlyOp) {
      const hasNew = totalReplies > lastRead;
      const jumpBtn = document.createElement("button");
      jumpBtn.type = "button";
      jumpBtn.className = "btn";
      jumpBtn.textContent = hasNew
        ? `跳到 #${lastRead + 1} 新回复`
        : `上次读到 #${lastRead}`;
      jumpBtn.onclick = () => {
        jumpBtn.disabled = true;
        jumpToFloor(hasNew ? lastRead + 1 : lastRead).finally(() => {
          jumpBtn.disabled = false;
        });
      };
      headActions.append(jumpBtn);
    }

    if (allReplies.length > 0 && opName) {
      const opBtn = document.createElement("button");
      opBtn.type = "button";
      opBtn.className = "btn" + (state.onlyOp ? " active" : "");
      opBtn.textContent = state.onlyOp ? "显示全部" : "只看 OP";
      opBtn.onclick = () => {
        state.onlyOp = !state.onlyOp;
        renderDetail();
      };
      headActions.append(opBtn);
    }

    head.append(headActions);
    wrap.append(head);

    if (!visibleReplies.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = state.onlyOp
        ? "楼主暂未在已加载回复中发言"
        : "暂无回复";
      wrap.append(empty);
    } else {
      let insertedDivider = false;
      for (const r of visibleReplies) {
        if (
          !insertedDivider &&
          !state.onlyOp &&
          lastRead > 0 &&
          r.floor > lastRead
        ) {
          insertedDivider = true;
          const div = document.createElement("div");
          div.className = "new-divider";
          div.textContent = `上次读到 #${lastRead} · 以下为新回复`;
          wrap.append(div);
        }

        const row = document.createElement("div");
        row.className = "reply-row";
        row.dataset.floor = String(r.floor);

        const rMeta = document.createElement("div");
        rMeta.className = "reply-meta";

        const left = document.createElement("div");
        const author = document.createElement("span");
        author.className = "reply-author";
        author.textContent = r.member?.username || "匿名";
        left.append(author);

        if (r.member?.username && r.member.username === opName) {
          const op = document.createElement("span");
          op.className = "op-tag";
          op.textContent = "OP";
          left.append(op);
        }

        if (lastRead > 0 && r.floor > lastRead) {
          const tag = document.createElement("span");
          tag.className = "op-tag";
          tag.textContent = "新";
          left.append(tag);
        }

        const time = document.createElement("span");
        time.textContent = ` · ${formatRelative(r.created)}`;
        left.append(time);

        const floor = document.createElement("span");
        floor.textContent = `#${r.floor}`;

        rMeta.append(left, floor);

        const rBody = document.createElement("div");
        rBody.className = "rich";
        renderRichContent(rBody, r.contentRendered, r.content, {
          interceptTopics: true,
          onOpenTopic: openTopic,
        });

        row.append(rMeta, rBody);
        wrap.append(row);
      }
    }

    if (state.activeHasMoreReplies) {
      const moreWrap = document.createElement("div");
      moreWrap.className = "load-more-wrap";
      const moreBtn = document.createElement("button");
      moreBtn.id = "replies-more-btn";
      moreBtn.type = "button";
      moreBtn.className = "btn";
      moreBtn.disabled = state.loadingMoreReplies;
      moreBtn.textContent = state.loadingMoreReplies
        ? "正在加载更多回复…"
        : `下滑加载更多回复 (${allReplies.length}/${totalReplies})`;
      moreBtn.onclick = loadMoreReplies;
      moreWrap.append(moreBtn);
      wrap.append(moreWrap);
    } else if (allReplies.length > 0 && !state.onlyOp) {
      const endWrap = document.createElement("div");
      endWrap.className = "load-more-wrap";
      endWrap.textContent = `已加载全部 ${allReplies.length} 条回复`;
      wrap.append(endWrap);
    }
  }

  async function openTopic(topicId, force = false) {
    if (!force && state.activeTopicId === null) {
      state.listScrollTop = $("list-scroll").scrollTop;
    }
    state.activeTopicId = topicId;
    state.loadingMoreReplies = false;
    state.onlyOp = false;
    state.readIds.add(topicId);
    $("list-view").hidden = true;
    $("detail-view").hidden = false;
    $("detail-error").hidden = true;
    $("append-btn").hidden = true;
    $("refresh-detail").disabled = true;
    $("detail-scroll").scrollTop = 0;

    const seq = ++state.detailSeq;
    if (!force) {
      const wrap = $("detail-content");
      wrap.replaceChildren();
      const loading = document.createElement("div");
      loading.className = "empty";
      loading.textContent = "加载中…";
      wrap.append(loading);
    }

    try {
      const data = await request("topic", { id: topicId, force });
      if (seq !== state.detailSeq) return;
      state.activeTopic = data.topic;
      state.activeReplies = data.replies || [];
      state.activeRepliesPage = data.repliesPage || 1;
      state.activeHasMoreReplies = Boolean(data.hasMoreReplies);
      state.activeLastReadFloor = Number(data.lastReadFloor) || 0;
      state.activeFurthestFloor = state.activeLastReadFloor;
      state.activeBookmarked = Boolean(data.bookmarked);
      renderDetail();
      requestAnimationFrame(() => {
        scheduleProgressSave();
        maybeAutoLoadReplies();
      });
    } catch (err) {
      if (seq !== state.detailSeq) return;
      $("detail-error-text").textContent = err?.message || String(err);
      $("detail-error").hidden = false;
    } finally {
      if (seq === state.detailSeq) {
        $("refresh-detail").disabled = false;
      }
    }
  }

  function backToList() {
    flushProgress();
    state.activeTopicId = null;
    state.activeTopic = null;
    $("detail-view").hidden = true;
    $("list-view").hidden = false;
    if (state.tab === "bookmarks") {
      loadFeed(false);
    } else {
      renderList();
      $("list-scroll").scrollTop = state.listScrollTop;
    }
  }

  function maybeAutoLoadReplies() {
    if (
      state.activeTopicId === null ||
      !state.activeHasMoreReplies ||
      state.loadingMoreReplies
    ) {
      return;
    }
    const el = $("detail-scroll");
    if (!el || el.clientHeight <= 0) return;
    const remain = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (remain <= 200) {
      loadMoreReplies();
    }
  }

  function bindDetailEvents() {
    $("detail-scroll").addEventListener(
      "scroll",
      () => {
        scheduleProgressSave();
        maybeAutoLoadReplies();
      },
      { passive: true },
    );

    $("back-btn").onclick = backToList;
    $("back-btn-bottom").onclick = backToList;
    $("detail-top").onclick = () => ($("detail-scroll").scrollTop = 0);
    $("refresh-detail").onclick = () => {
      if (state.activeTopicId) openTopic(state.activeTopicId, true);
    };
    $("detail-retry").onclick = () => {
      if (state.activeTopicId) openTopic(state.activeTopicId, true);
    };
    $("open-external-bottom").onclick = () => {
      if (state.activeTopic?.url) openExternal(state.activeTopic.url);
    };
    $("append-btn").onclick = () => {
      if (state.activeTopic?.id) {
        openExternal(
          `https://www.v2ex.com/append/topic/${state.activeTopic.id}`,
        );
      }
    };
    $("bookmark-btn").onclick = async () => {
      if (!state.activeTopic) return;
      $("bookmark-btn").disabled = true;
      try {
        const res = await request("bookmark.toggle", {
          topic: state.activeTopic,
        });
        state.bookmarkIds = new Set(res.bookmarkIds || []);
        state.activeBookmarked = Boolean(res.bookmarked);
        updateBookmarkButton(state.activeBookmarked);
      } catch (err) {
        $("detail-error-text").textContent = err?.message || String(err);
        $("detail-error").hidden = false;
      } finally {
        $("bookmark-btn").disabled = false;
      }
    };
  }

  return {
    openTopic,
    backToList,
    maybeAutoLoadReplies,
    flushProgress,
    bindDetailEvents,
  };
}
