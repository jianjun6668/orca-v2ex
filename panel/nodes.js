import {
  $,
  formatCompactCount,
  persistNav,
  request,
  state,
} from "./state.js";

export function createNodesController({ loadFeed, renderTabs }) {
  let draggingNodeName = "";

  function updateStripArrows() {
    const strip = $("channel-strip");
    const prev = $("strip-prev");
    const next = $("strip-next");
    if (!strip || !prev || !next) return;
    const overflow = strip.scrollWidth > strip.clientWidth + 2;
    prev.hidden = !overflow || strip.scrollLeft <= 2;
    next.hidden =
      !overflow ||
      strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 2;
  }

  async function reorderNodes(fromName, toName, placeAfter) {
    if (!fromName || !toName || fromName === toName) return;
    const fromIdx = state.nodes.findIndex((n) => n.name === fromName);
    if (fromIdx < 0) return;
    const next = [...state.nodes];
    const [moved] = next.splice(fromIdx, 1);
    let toIdx = next.findIndex((n) => n.name === toName);
    if (toIdx < 0) return;
    if (placeAfter) toIdx += 1;
    next.splice(toIdx, 0, moved);
    state.nodes = next;
    renderNodePills();
    if (state.nodesEditorOpen) renderNodeCatalog();
    try {
      const res = await request("nodes.save", { nodes: state.nodes });
      if (res?.nodes?.length) state.nodes = res.nodes;
    } catch {}
  }

  function attachNodeDrag(el, nodeName) {
    el.draggable = true;
    el.addEventListener("dragstart", (e) => {
      draggingNodeName = nodeName;
      el.classList.add("dragging");
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", nodeName);
      }
    });
    el.addEventListener("dragover", (e) => {
      if (!draggingNodeName || draggingNodeName === nodeName) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      const rect = el.getBoundingClientRect();
      const after = e.clientX > rect.left + rect.width / 2;
      el.classList.toggle("drag-before", !after);
      el.classList.toggle("drag-after", after);
    });
    el.addEventListener("dragleave", () => {
      el.classList.remove("drag-before", "drag-after");
    });
    el.addEventListener("drop", (e) => {
      if (!draggingNodeName || draggingNodeName === nodeName) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const after = e.clientX > rect.left + rect.width / 2;
      el.classList.remove("drag-before", "drag-after");
      const src = draggingNodeName;
      draggingNodeName = "";
      reorderNodes(src, nodeName, after);
    });
    el.addEventListener("dragend", () => {
      draggingNodeName = "";
      el.classList.remove("dragging", "drag-before", "drag-after");
    });
  }

  function renderNodePills() {
    const wrap = $("node-tabs");
    wrap.replaceChildren();
    for (const n of state.nodes) {
      const isActive = state.tab === "node" && state.node === n.name;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tab" + (isActive ? " active" : "");
      btn.textContent = n.title;
      btn.title = `${n.name}（可左右拖拽排序）`;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(isActive));
      attachNodeDrag(btn, n.name);
      btn.onclick = () => {
        if (state.tab === "node" && state.node === n.name) return;
        if (state.tab !== "search") state.lastNonSearchTab = state.tab;
        state.tab = "node";
        state.node = n.name;
        state.selectedIndex = -1;
        state.items = [];
        persistNav();
        $("list-scroll").scrollTop = 0;
        btn.scrollIntoView({ inline: "nearest", behavior: "smooth" });
        loadFeed(false);
      };
      wrap.append(btn);
    }
    requestAnimationFrame(updateStripArrows);
  }

  function renderNodeCatalog() {
    const catsWrap = $("node-cats");
    catsWrap.replaceChildren();
    for (const c of state.nodeCategories) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className =
        "pill" + (state.nodeCatalogCat === c.id ? " active" : "");
      btn.textContent = c.label;
      btn.onclick = () => {
        state.nodeCatalogCat = c.id;
        renderNodeCatalog();
      };
      catsWrap.append(btn);
    }

    const selectedMap = new Map(state.nodes.map((n) => [n.name, n]));
    $("nodes-selected-count").textContent = `已选 ${state.nodes.length} 个`;

    const listWrap = $("catalog-list");
    listWrap.replaceChildren();

    const q = state.nodeCatalogQuery.trim().toLowerCase();
    let filtered;
    if (q) {
      filtered = state.nodeCatalog
        .filter(
          (n) =>
            n.name.toLowerCase().includes(q) ||
            n.title.toLowerCase().includes(q),
        )
        .slice(0, 80);
    } else if (state.nodeCatalogCat === "selected") {
      filtered = state.nodes.map((n) => {
        const full = state.nodeCatalog.find((c) => c.name === n.name);
        return full || { ...n, topics: 0, category: "other" };
      });
    } else if (state.nodeCatalogCat === "hot") {
      filtered = state.nodeCatalog.slice(0, 60);
    } else {
      filtered = state.nodeCatalog
        .filter((n) => n.category === state.nodeCatalogCat)
        .slice(0, 80);
    }

    if (!filtered.length) {
      const empty = document.createElement("span");
      empty.className = "muted";
      empty.textContent = q ? `未找到匹配「${q}」的节点` : "暂无节点";
      listWrap.append(empty);
      return;
    }

    for (const item of filtered) {
      const isSelected = selectedMap.has(item.name);
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "cat-chip" + (isSelected ? " selected" : "");
      chip.title =
        state.nodeCatalogCat === "selected" && !q
          ? `${item.name}（可拖拽调整顺序）`
          : item.name;
      if (state.nodeCatalogCat === "selected" && !q) {
        attachNodeDrag(chip, item.name);
      }

      const label = document.createElement("span");
      label.textContent = `${isSelected ? "✓" : "+"} ${item.title}`;
      chip.append(label);

      if (item.topics > 0) {
        const count = document.createElement("span");
        count.className = "cat-count";
        count.textContent = formatCompactCount(item.topics);
        chip.append(count);
      }

      chip.onclick = async () => {
        const msg = $("node-msg");
        msg.hidden = true;
        let next;
        if (selectedMap.has(item.name)) {
          if (state.nodes.length <= 1) {
            msg.textContent = "至少保留 1 个节点";
            msg.hidden = false;
            return;
          }
          next = state.nodes.filter((n) => n.name !== item.name);
        } else {
          next = [...state.nodes, { name: item.name, title: item.title }];
        }
        state.nodes = next;
        if (!state.nodes.some((n) => n.name === state.node)) {
          state.node = state.nodes[0].name;
          persistNav();
        }
        renderNodePills();
        renderNodeCatalog();
        try {
          const res = await request("nodes.save", { nodes: state.nodes });
          state.nodes = res.nodes || state.nodes;
        } catch (err) {
          msg.textContent = err?.message || String(err);
          msg.hidden = false;
        }
      };

      listWrap.append(chip);
    }
  }

  async function openNodesEditor() {
    state.nodesEditorOpen = true;
    state.nodeCatalogQuery = "";
    $("node-search-input").value = "";
    $("node-msg").hidden = true;
    renderTabs();
    $("node-search-input").focus();

    if (!state.nodeCatalog.length) {
      const listWrap = $("catalog-list");
      listWrap.replaceChildren();
      const loading = document.createElement("span");
      loading.className = "muted";
      loading.textContent = "正在加载全站节点目录…";
      listWrap.append(loading);
      try {
        const res = await request("nodes.catalog", {});
        state.nodeCategories = res.categories || [];
        state.nodeCatalog = res.catalog || [];
        if (res.nodes?.length) state.nodes = res.nodes;
        renderNodePills();
      } catch (err) {
        $("node-msg").textContent = err?.message || String(err);
        $("node-msg").hidden = false;
        return;
      }
    }
    renderNodeCatalog();
  }

  function closeNodesEditor() {
    if (!state.nodesEditorOpen) return;
    state.nodesEditorOpen = false;
    renderTabs();
    renderNodePills();
  }

  function bindNodesEvents() {
    $("channel-strip").addEventListener(
      "wheel",
      (e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          e.preventDefault();
          $("channel-strip").scrollLeft += e.deltaY;
        }
      },
      { passive: false },
    );
    $("channel-strip").addEventListener("scroll", updateStripArrows, {
      passive: true,
    });
    $("strip-prev").onclick = () => {
      const s = $("channel-strip");
      s.scrollBy({
        left: -Math.max(120, s.clientWidth * 0.7),
        behavior: "smooth",
      });
    };
    $("strip-next").onclick = () => {
      const s = $("channel-strip");
      s.scrollBy({
        left: Math.max(120, s.clientWidth * 0.7),
        behavior: "smooth",
      });
    };
    window.addEventListener("resize", updateStripArrows);

    $("nodes-edit-btn").onclick = () => {
      if (state.nodesEditorOpen) closeNodesEditor();
      else openNodesEditor();
    };
    $("nodes-done-btn").onclick = closeNodesEditor;
    $("nodes-backdrop").onclick = closeNodesEditor;

    $("node-search-input").oninput = (e) => {
      state.nodeCatalogQuery = e.target.value;
      renderNodeCatalog();
    };

    $("nodes-reset-btn").onclick = async () => {
      $("nodes-reset-btn").disabled = true;
      try {
        const res = await request("nodes.reset", {});
        state.nodes = res.nodes || state.nodes;
        if (!state.nodes.some((n) => n.name === state.node)) {
          state.node = state.nodes[0]?.name || "programmer";
          persistNav();
        }
        renderNodePills();
        renderNodeCatalog();
      } catch (err) {
        $("node-msg").textContent = err?.message || String(err);
        $("node-msg").hidden = false;
      } finally {
        $("nodes-reset-btn").disabled = false;
      }
    };
  }

  return {
    updateStripArrows,
    renderNodePills,
    renderNodeCatalog,
    openNodesEditor,
    closeNodesEditor,
    bindNodesEvents,
  };
}
