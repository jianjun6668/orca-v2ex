import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyNode,
  createTtlCache,
  deleteNotification,
  extractTopicIdFromText,
  fetchAllNodes,
  fetchFeed,
  fetchImageDataUrl,
  fetchMember,
  fetchNodeInfo,
  fetchNotifications,
  fetchTopicDetail,
  fetchTopicRepliesPage,
  fetchUserTopics,
  isSafePublicImageUrl,
  normalizeReply,
  normalizeTopic,
  parseTimestampSec,
  sanitizeNodeName,
  sanitizeToken,
  sanitizeTopicId,
  searchTopics,
} from "./core.mjs";

function mockFetch(routes) {
  return async (url) => {
    const key = url.replace("https://www.v2ex.com", "");
    const entry = routes[key];
    if (!entry) {
      return {
        ok: false,
        status: 404,
        text: async () => "Not Found",
      };
    }
    const status = entry.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () =>
        typeof entry.body === "string" ? entry.body : JSON.stringify(entry.body),
    };
  };
}

test("sanitizeNodeName accepts valid slugs and rejects invalid ones", () => {
  assert.equal(sanitizeNodeName(" Programmer "), "programmer");
  assert.equal(sanitizeNodeName("apple_dev-1"), "apple_dev-1");
  assert.throws(() => sanitizeNodeName(""), /节点标识/);
  assert.throws(() => sanitizeNodeName("bad/node"), /节点标识/);
});

test("sanitizeTopicId validates positive integers", () => {
  assert.equal(sanitizeTopicId(12345), 12345);
  assert.equal(sanitizeTopicId("42"), 42);
  assert.throws(() => sanitizeTopicId(0), /无效的话题 ID/);
  assert.throws(() => sanitizeTopicId("abc"), /无效的话题 ID/);
});

test("normalizeTopic and normalizeReply produce clean structures", () => {
  const topic = normalizeTopic({
    id: 1001,
    title: "测试话题",
    replies: 5,
    created: 1700000000,
    last_touched: 1700000300,
    content: "hello",
    content_rendered: "<p>hello</p>",
    node: { name: "programmer", title: "程序员" },
    member: { username: "alice" },
  });
  assert.equal(topic.id, 1001);
  assert.equal(topic.url, "https://www.v2ex.com/t/1001");
  assert.equal(topic.node.title, "程序员");
  assert.equal(topic.member.username, "alice");

  const reply = normalizeReply(
    {
      id: 9001,
      created: 1700000100,
      content: "hi",
      content_rendered: "<p>hi</p>",
      member: { username: "bob" },
    },
    0,
  );
  assert.equal(reply.floor, 1);
  assert.equal(reply.member.username, "bob");
});

test("fetchFeed fetches hot, latest, and node feeds", async () => {
  const sample = [
    {
      id: 1,
      title: "热门贴",
      replies: 12,
      created: 1700000000,
      node: { name: "create", title: "分享创造" },
      member: { username: "dev" },
    },
  ];
  const fetchImpl = mockFetch({
    "/api/topics/hot.json": { body: sample },
    "/api/topics/latest.json": { body: sample },
    "/api/topics/show.json?node_name=programmer": { body: sample },
  });

  const hot = await fetchFeed("hot", "", { fetchImpl });
  assert.equal(hot.length, 1);
  assert.equal(hot[0].title, "热门贴");

  const latest = await fetchFeed("latest", "", { fetchImpl });
  assert.equal(latest.length, 1);

  const node = await fetchFeed("node", "programmer", { fetchImpl });
  assert.equal(node.length, 1);
});

test("fetchTopicDetail combines topic and replies and handles rate limit", async () => {
  const fetchImpl = mockFetch({
    "/api/topics/show.json?id=88": {
      body: [
        {
          id: 88,
          title: "详情测试",
          content: "正文",
          content_rendered: "<p>正文</p>",
          replies: 1,
          created: 1700000000,
          node: { name: "qna", title: "问与答" },
          member: { username: "op" },
        },
      ],
    },
    "/api/replies/show.json?topic_id=88": {
      body: [
        {
          id: 501,
          created: 1700000050,
          content: "一楼",
          content_rendered: "<p>一楼</p>",
          member: { username: "replier" },
        },
      ],
    },
    "/api/topics/show.json?id=99": { status: 429, body: "" },
    "/api/replies/show.json?topic_id=99": { status: 429, body: "" },
  });

  const detail = await fetchTopicDetail(88, { fetchImpl });
  assert.equal(detail.topic.title, "详情测试");
  assert.equal(detail.replies.length, 1);
  assert.equal(detail.replies[0].floor, 1);

  await assert.rejects(
    () => fetchTopicDetail(99, { fetchImpl }),
    /限流/,
  );
});

test("createTtlCache expires entries after TTL", () => {
  let now = 1000;
  const cache = createTtlCache(500, () => now);
  cache.set("hot", [1, 2, 3]);
  assert.deepEqual(cache.get("hot")?.value, [1, 2, 3]);
  now = 1499;
  assert.deepEqual(cache.get("hot")?.value, [1, 2, 3]);
  now = 1500;
  assert.equal(cache.get("hot"), null);
});

test("sanitizeToken and fetchMember authenticate with Bearer header", async () => {
  assert.throws(() => sanitizeToken("short"), /Personal Access Token/);
  assert.throws(() => sanitizeToken("has space inside token"), /Token/);

  let seenAuth = "";
  const fetchImpl = async (url, init) => {
    seenAuth = init?.headers?.Authorization || "";
    if (url.endsWith("/api/v2/member")) {
      return {
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            success: true,
            message: "",
            result: {
              id: 7,
              username: "livid",
              tagline: "Way to Explore",
              created: 1300000000,
            },
          }),
      };
    }
    return { ok: false, status: 401, text: async () => "" };
  };

  const member = await fetchMember("pat_1234567890abcdef", { fetchImpl });
  assert.equal(seenAuth, "Bearer pat_1234567890abcdef");
  assert.equal(member.username, "livid");
  assert.equal(member.url, "https://www.v2ex.com/member/livid");
});

test("fetchNotifications and deleteNotification parse topic links", async () => {
  assert.equal(
    extractTopicIdFromText('<a href="/t/123456#reply2">测试</a>'),
    123456,
  );
  let deletedUrl = "";
  const fetchImpl = async (url, init) => {
    if (init?.method === "DELETE") {
      deletedUrl = url;
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true, message: "" }),
      };
    }
    return {
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          success: true,
          result: [
            {
              id: 9001,
              created: 1700000000,
              text: '<a href="/member/bob">bob</a> 在 <a href="/t/8888#reply1">测试贴</a> 中回复了你',
              payload: "写得不错",
              member: { username: "bob" },
            },
          ],
        }),
    };
  };

  const list = await fetchNotifications("pat_1234567890abcdef", 1, {
    fetchImpl,
  });
  assert.equal(list.length, 1);
  assert.equal(list[0].topicId, 8888);
  assert.equal(list[0].payload, "写得不错");

  await deleteNotification("pat_1234567890abcdef", 9001, { fetchImpl });
  assert.ok(deletedUrl.endsWith("/api/v2/notifications/9001"));
});

test("searchTopics queries SOV2EX and normalizes hits with pagination", async () => {
  assert.ok(parseTimestampSec("2026-12-24T02:23:58") > 1700000000);
  await assert.rejects(() => searchTopics("   "), /请输入搜索关键词/);

  let seenUrl = "";
  const fetchImpl = async (url) => {
    seenUrl = url;
    return {
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          total: 42,
          hits: [
            {
              _source: {
                id: 1267172,
                title: "Claude Code 体验分享",
                content: "这是一段很长的正文内容   带换行",
                member: "alice",
                created: "2026-12-24T02:23:58",
                replies: 15,
                node: 300,
              },
            },
          ],
        }),
    };
  };

  const res = await searchTopics("claude", {
    sort: "created",
    from: 0,
    size: 20,
    fetchImpl,
  });
  assert.ok(seenUrl.includes("q=claude"));
  assert.ok(seenUrl.includes("sort=created"));
  assert.equal(res.total, 42);
  assert.equal(res.hasMore, true);
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].id, 1267172);
  assert.equal(res.items[0].member.username, "alice");
  assert.equal(res.items[0].excerpt, "这是一段很长的正文内容 带换行");
});

test("normalizeTopic preserves supplements and fetchTopicRepliesPage offsets floors", async () => {
  const topic = normalizeTopic({
    id: 2024,
    title: "带附言的话题",
    replies: 45,
    created: 1700000000,
    supplements: [
      {
        id: 11,
        created: 1700000500,
        content: "补充说明",
        content_rendered: "<p>补充说明</p>",
      },
    ],
    node: { name: "programmer", title: "程序员" },
    member: { username: "op" },
  });
  assert.equal(topic.supplements.length, 1);
  assert.equal(topic.supplements[0].index, 1);
  assert.equal(topic.supplements[0].content, "补充说明");

  const fetchImpl = async (url) => {
    assert.ok(url.endsWith("/api/v2/topics/2024/replies?p=2"));
    return {
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          success: true,
          result: [
            {
              id: 701,
              created: 1700000900,
              content: "第21楼",
              content_rendered: "<p>第21楼</p>",
              member: { username: "u21" },
            },
          ],
        }),
    };
  };

  const page2 = await fetchTopicRepliesPage(2024, 2, {
    token: "pat_1234567890abcdef",
    fetchImpl,
  });
  assert.equal(page2.length, 1);
  assert.equal(page2[0].floor, 21);
});

test("fetchUserTopics fetches topics authored by username", async () => {
  await assert.rejects(() => fetchUserTopics("bad/name"), /用户名/);
  let seenUrl = "";
  const fetchImpl = async (url) => {
    seenUrl = url;
    return {
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify([
          {
            id: 3001,
            title: "我发的帖子",
            replies: 18,
            created: 1700000000,
            last_touched: 1700000800,
            node: { name: "create", title: "分享创造" },
            member: { username: "spring" },
          },
        ]),
    };
  };
  const items = await fetchUserTopics("spring", { fetchImpl });
  assert.ok(seenUrl.endsWith("/api/topics/show.json?username=spring"));
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "我发的帖子");
});

test("fetchNodeInfo resolves official node title and rejects missing node", async () => {
  const fetchImpl = async (url) => {
    if (url.endsWith("/api/nodes/show.json?name=python")) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ name: "python", title: "Python" }),
      };
    }
    return { ok: false, status: 404, text: async () => "Not Found" };
  };
  const info = await fetchNodeInfo("Python", { fetchImpl });
  assert.equal(info.name, "python");
  assert.equal(info.title, "Python");
  await assert.rejects(() => fetchNodeInfo("nope", { fetchImpl }), /未找到/);
});

test("classifyNode and fetchAllNodes group and sort nodes by activity", async () => {
  assert.equal(classifyNode({ name: "rust", parent_node_name: "programming" }), "tech");
  assert.equal(classifyNode({ name: "ipad", parent_node_name: "apple" }), "apple");
  assert.equal(classifyNode({ name: "shanghai", parent_node_name: "cn" }), "life");

  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    text: async () =>
      JSON.stringify([
        { name: "rust", title: "Rust", topics: 1800, parent_node_name: "programming" },
        { name: "qna", title: "问与答", topics: 240000, parent_node_name: "v2ex" },
        { name: "macos", title: "macOS", topics: 24000, parent_node_name: "apple" },
      ]),
  });

  const all = await fetchAllNodes({ fetchImpl });
  assert.equal(all.length, 3);
  assert.equal(all[0].name, "qna");
  assert.equal(all[0].category, "qna");
  assert.equal(all[1].name, "macos");
  assert.equal(all[1].category, "apple");
  assert.equal(all[2].name, "rust");
  assert.equal(all[2].category, "tech");
});

test("isSafePublicImageUrl blocks private hosts and fetchImageDataUrl encodes image", async () => {
  assert.equal(isSafePublicImageUrl("https://cdn.nodeimage.com/a.png"), true);
  assert.equal(isSafePublicImageUrl("http://127.0.0.1/secret.png"), false);
  assert.equal(isSafePublicImageUrl("http://localhost:3000/a.png"), false);
  assert.equal(isSafePublicImageUrl("file:///etc/passwd"), false);

  const bytes = new Uint8Array([137, 80, 78, 71]);
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    headers: {
      get: (k) => (k.toLowerCase() === "content-type" ? "image/png" : "4"),
    },
    arrayBuffer: async () => bytes.buffer,
  });

  const res = await fetchImageDataUrl("https://cdn.nodeimage.com/a.png", {
    fetchImpl,
  });
  assert.ok(res.dataUrl.startsWith("data:image/png;base64,"));
  assert.equal(res.bytes, 4);
});
