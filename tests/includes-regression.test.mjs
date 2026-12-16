import { test } from "node:test";
import assert from "node:assert/strict";
import { createWordPress, WordPressClient, executeWordPressBatch } from "@jellydai/wp-ts-sdk";

/** 构造只支持页码的层级分类控制器，记录查询以检查重复读取。 */
function categories() {
  const calls = [];
  const wp = createWordPress({
    /** 模拟五条分类项，返回实际窗口对应的列表。 */
    async request({ query }) {
      calls.push(query);
      assert.equal(query.offset, undefined);
      const start = (query.page - 1) * query.per_page;
      const data = [1, 2, 3, 4, 5].slice(start, start + query.per_page).map((id) => ({ id }));
      return { data, pagination: { total: 5, totalPages: Math.ceil(5 / query.per_page) } };
    },
  });
  return { wp, calls };
}

test("Hierarchical term offsets merge adjacent pages on demand while preserving filters and pagination headers", async () => {
  const { wp, calls } = categories();
  const result = await wp.getTerms({ taxonomy: "category", offset: 1, perPage: 2, hideEmpty: false });
  assert.deepEqual(
    result.items.map((t) => t.id),
    [2, 3],
  );
  assert.deepEqual(result.pagination, { total: 5, totalPages: 3 });
  assert.deepEqual(
    calls.map((q) => q.page),
    [1, 2],
  );
  assert.ok(calls.every((q) => q.hide_empty === false));
  const target = wp.rest.resolve("taxonomy", "category");
  assert.deepEqual((await wp.rest.list({ target, offset: 4, perPage: 2, fields: "id" })).items, [{ id: 5 }]);
  assert.equal(calls.at(-1)._fields, "id");
  assert.deepEqual((await wp.rest.list({ target, offset: 5, perPage: 2 })).items, []);
  assert.deepEqual((await wp.rest.list({ target, offset: 3 })).items, [{ id: 4 }, { id: 5 }]);
});

test("Hierarchical term iteration reads each page once and stops without prefetching", async () => {
  const { wp, calls } = categories();
  const data = await Array.fromAsync(wp.iterateTerms({ offset: 1, perPage: 2 }));
  assert.deepEqual(
    data.map((t) => t.id),
    [2, 3, 4, 5],
  );
  assert.deepEqual(
    calls.map((q) => q.page),
    [1, 2, 3],
  );
  calls.length = 0;
  const target = wp.rest.resolve("taxonomy", "category");
  for await (const row of wp.rest.iterate({ target, offset: 3, perPage: 2 })) {
    assert.equal(row.id, 4);
    break;
  }
  assert.deepEqual(
    calls.map((q) => q.page),
    [2],
  );
});

test("Page and offset iterators skip consecutive empty pages and advance by the full window after short pages", async () => {
  const calls = [];
  const wp = createWordPress({
    /** 第一、三、四页均没有可见记录。 */
    async request({ query }) {
      const page = query.page ?? query.offset / 2 + 1;
      calls.push(query);
      return { data: [2, 5].includes(page) ? [{ id: page }] : [], pagination: { total: 10, totalPages: 5 } };
    },
  });
  assert.deepEqual(
    (await Array.fromAsync(wp.iterateMedia({ perPage: 2 }))).map((x) => x.id),
    [2, 5],
  );
  assert.deepEqual(
    calls.map((q) => q.page),
    [1, 2, 3, 4, 5],
  );
  calls.length = 0;
  assert.deepEqual(
    (await Array.fromAsync(wp.iteratePosts({ offset: 0, perPage: 2 }))).map((x) => x.id),
    [2, 5],
  );
  assert.deepEqual(
    calls.map((q) => q.offset),
    [0, 2, 4, 6, 8],
  );
});

test("Batch chunking and transport share site limits and avoid replay after disconnection", async () => {
  const calls = [];
  const client = new WordPressClient({
    /** 所有请求由模拟传输接管。 */
    baseUrl: "https://example.invalid",
    /** 第一块成功，第二块模拟连接中断。 */
    async fetchImplementation(url, init) {
      const { requests } = JSON.parse(init.body);
      calls.push(requests.length);
      if (calls.length > 1) throw new Error("offline");
      return Response.json({ responses: requests.map(() => ({ status: 201, body: { id: 1 } })) }, { status: 207 });
    },
  });
  const entries = Array.from({ length: 53 }, () => ({
    request: { path: "wp/v2/posts", method: "POST", body: { title: "Test" } },
  }));
  const result = await executeWordPressBatch(client, entries, "Test", (body) => body.id === 1, {
    maxItems: 26,
    requestBytes: 10000,
    totalBytes: 30000,
  });
  assert.deepEqual(calls, [26, 26]);
  assert.ok(result.slice(0, 26).every((x) => x.state === "succeeded"));
  assert.ok(result.slice(26, 52).every((x) => x.state === "unknown"));
  assert.equal(result[52].state, "notExecuted");
});

test("Permanent deletion verifies the ID, confirmation flag and snapshot without retrying", async () => {
  const replies = [
    { deleted: true, previous: { id: 7 } },
    { deleted: false, previous: { id: 7 } },
    { deleted: true, previous: { id: 8 } },
    { deleted: true },
    { id: 7, status: "trash" },
  ];
  const wp = createWordPress({
    /** 仅返回预置数据，绝不连接实际站点。 */
    async request() {
      return { data: replies.shift() };
    },
  });
  assert.equal((await wp.deleteTerm(7)).previous.id, 7);
  await assert.rejects(wp.deletePost(7, "post", true), /not confirmed/);
  await assert.rejects(wp.deletePage(7, true), /not confirmed/);
  await assert.rejects(wp.deleteMedia(7, true), /not confirmed/);
  await assert.rejects(wp.deletePage(7, "false"), /Invalid force/);
  assert.equal((await wp.deletePost(7)).status, "trash");
  assert.equal(replies.length, 0);
});

test("Media filters combine groups and MIME types and reject unfiltered results and invalid settings", async () => {
  let calls = 0;
  const wp = createWordPress({
    /** 模拟站点忽略未知 MIME 后返回的集合。 */
    async request() {
      calls++;
      return {
        data: [
          { id: 1, mime_type: "image/png" },
          { id: 2, mime_type: "video/mp4" },
        ],
        pagination: { total: 2, totalPages: 1 },
      };
    },
  });
  assert.equal((await wp.getMediaItems({ mediaType: "image", mimeType: "video/mp4" })).items.length, 2);
  await assert.rejects(wp.getMediaItems({ mimeType: "image/x-unknown" }), /MIME/);
  assert.throws(() => wp.updateSiteSettings({ email: "bad" }), /email/);
  assert.throws(() => wp.updateSiteSettings({ url: "file:///tmp" }), /url/);
  assert.throws(() => wp.getPlugins({ stats: "active" }), /Unsupported/);
  assert.equal(calls, 2);
});

test("Resource resolution respects taxonomy associations, registration order and independent namespaces", async () => {
  const calls = [];
  const wp = createWordPress({
    /** 捕获文章控制器的分类查询和写入字段。 */
    async request(input) {
      calls.push(input);
      return input.method === "GET"
        ? { data: [], pagination: { total: 0, totalPages: 0 } }
        : { data: { id: 8, type: "book" } };
    },
  });
  const genre = wp.registerTaxonomy("genre", [], {
    restBase: "genres",
    showInRest: true,
    restNamespace: "example/v1",
    hierarchical: true,
  });
  wp.registerTaxonomy("region", "book", { showInRest: true });
  wp.registerPostType("book", { showInRest: true, taxonomies: ["genre"], supports: ["post-formats"] });
  assert.deepEqual(wp.getObjectTaxonomies("book"), ["genre", "region"]);
  assert.equal(
    wp.rest.resources().some((x) => x.slug === "genre"),
    true,
  );
  assert.equal(wp.rest.getConfig(wp.rest.resolve("taxonomy", "genre")).namespace, "example/v1");
  await wp.getPosts({ type: "book", taxQuery: [{ taxonomy: "genre", terms: [2] }] });
  assert.equal(calls[0].query["genres[terms]"], "2");
  await wp.createPost({ type: "book", format: "aside", taxonomies: { genre: [2] } });
  assert.deepEqual(calls[1].body, { format: "aside", genres: [2] });
  genre.types = [];
  assert.deepEqual(wp.getObjectTaxonomies("book"), ["region"]);
  await assert.rejects(wp.createPost({ type: "book", taxonomies: { genre: [] } }), /Unsupported taxonomy/);
  assert.equal(calls.length, 2);
});

test("Custom routes protect dedicated controllers and native fields and resolve again after changes", () => {
  const wp = createWordPress({
    async request() {
      assert.fail("Unexpected request");
    },
  });
  const book = wp.registerPostType("book", { restBase: "Media" });
  book.showInRest = true;
  assert.throws(() => wp.rest.resolve("post", "book"), /Duplicate/);
  book.restBase = "books";
  assert.equal(wp.rest.getConfig(wp.rest.resolve("post", "book")).route, "books");
  const genre = wp.registerTaxonomy("genre", "book", { showInRest: true, restBase: "guid" });
  assert.throws(() => wp.rest.resolve("post", "book"), /reserved/);
  genre.restBase = "genres";
  assert.equal(wp.rest.getConfig(wp.rest.resolve("post", "book")).taxonomies.genre, "genres");
});

test("The registry keeps REST fields, ignores legacy admin settings and isolates relationships and capabilities", () => {
  const wp = createWordPress({
    /** 注册表解析完全在本地进行。 */
    async request() {
      assert.fail("Unexpected request");
    },
  });
  const legacy = { label: "Story", labels: {}, show_ui: true, rewrite: true, capabilities: {}, showInRest: true };
  const supports = { "page-attributes": true };
  const taxonomies = ["genre"];
  const type = wp.registerPostType("story", { ...legacy, supports, taxonomies, restBase: "stories" });
  supports["page-attributes"] = false;
  taxonomies.length = 0;
  const taxonomy = wp.registerTaxonomy("genre", [], { ...legacy, restBase: "genres", hierarchical: true });
  const shared = ["slug", "hierarchical", "showInRest", "restBase", "restNamespace", "builtIn"];
  for (const post of [type, wp.getPostType("page")])
    assert.deepEqual(Object.keys(post).sort(), [...shared, "supports", "taxonomies"].sort());
  for (const tax of [taxonomy, wp.getTaxonomy("category")])
    assert.deepEqual(Object.keys(tax).sort(), [...shared, "types"].sort());
  const config = wp.rest.getConfig(wp.rest.resolve("post", "story"));
  assert.equal(config.route, "stories");
  assert.equal(config.capabilities.menuOrder, true);
  assert.equal(config.taxonomies.genre, "genres");
  assert.deepEqual(taxonomy.types, ["story"]);
  assert.equal(wp.rest.getConfig(wp.rest.resolve("taxonomy", "genre")).capabilities.hierarchical, true);
});

test("Writes freeze targets and taxonomy parameters and reject mismatched response IDs and types", async () => {
  const calls = [];
  const replies = [{ id: 7, type: "post", categories: [3], tags: [] }, { id: 8 }, { id: 7, taxonomy: "post_tag" }];
  const wp = createWordPress({
    /** 模拟位置正确但内容与目标不一致的成功响应。 */
    async request(input) {
      calls.push(input);
      return { data: replies.shift() };
    },
  });
  const input = {
    target: wp.rest.resolve("post", "post"),
    id: 7,
    data: { categories: [3], meta: { nested: { flag: true } } },
  };
  const result = wp.rest.update(input);
  input.id = 8;
  input.data.categories.push(4);
  input.data.meta.nested.flag = false;
  await result;
  assert.equal(calls[0].path, "wp/v2/posts/7");
  assert.deepEqual(calls[0].body, { categories: [3], meta: { nested: { flag: true } } });
  await assert.rejects(wp.updatePost(7, { title: "x" }), /Unexpected resource/);
  await assert.rejects(wp.updateTerm(7, { name: "x" }), /Unexpected resource/);
  await assert.rejects(wp.createPost({ format: "invalid" }), /Invalid post format/);
  assert.equal(calls.length, 3);
});

test("Reads verify IDs and resource types while allowing projections to omit IDs", async () => {
  const replies = [{ id: 9 }, { id: 8, taxonomy: "post_tag" }, [{ id: 8, type: "page" }], {}, { slug: "demo" }];
  const wp = createWordPress({
    /** 按顺序提供编号错误、类型错误及字段裁剪后的响应。 */
    async request() {
      return { data: replies.shift(), pagination: { total: 1, totalPages: 1 } };
    },
  });
  const target = wp.rest.resolve("post", "post");
  await assert.rejects(wp.getPost(8), /Unexpected resource/);
  await assert.rejects(wp.getTerm(8), /Unexpected resource/);
  await assert.rejects(wp.getPosts(), /Unexpected resource/);
  await assert.rejects(wp.getPostMeta(8), /Response id/);
  assert.deepEqual(await wp.rest.get({ target, id: 8, fields: "slug" }), { slug: "demo" });
});

test("Batch preflight freezes paths, queries, bodies and limits for later chunks", async () => {
  const calls = [];
  const client = new WordPressClient({
    /** 使用本地响应记录实际发送的子请求。 */
    baseUrl: "https://example.invalid",
    /** 每次仅接收一项并返回成功结果。 */
    async fetchImplementation(url, init) {
      calls.push(JSON.parse(init.body).requests[0]);
      return Response.json({ responses: [{ status: 201, body: { id: 8 } }] }, { status: 207 });
    },
  });
  const entries = [1, 2].map((id) => ({
    request: { method: "POST", path: "wp/v2/posts/" + id, query: { context: "edit" }, body: { meta: { key: id } } },
  }));
  const limits = { maxItems: 1, requestBytes: 500, totalBytes: 1000 };
  const pending = executeWordPressBatch(client, entries, "Post", (body) => body.id === 8, limits);
  entries[1].request.path = "wp/v2/posts/99";
  entries[1].request.query.context = "view";
  entries[1].request.body.meta.key = 99;
  limits.maxItems = 0;
  const result = await pending;
  assert.equal(result[1].entry, entries[1]);
  assert.equal(result[1].state, "succeeded");
  assert.equal(calls[1].path, "/wp/v2/posts/2?context=edit");
  assert.deepEqual(calls[1].body, { meta: { key: 2 } });
});

test("Built-in and custom taxonomy fields round-trip using the initial request mapping", async () => {
  const wp = createWordPress({
    /** 切换后续请求使用的字段名，当前响应仍使用原来的字段。 */
    async request({ body }) {
      assert.deepEqual(body, { topics: [7], genres: [], tags: [3] });
      wp.getTaxonomy("category").restBase = "changed";
      return { data: { id: 1, ...body } };
    },
  });
  wp.getTaxonomy("category").restBase = "topics";
  wp.registerTaxonomy("genre", "post", { showInRest: true, restBase: "genres" });
  const post = await wp.updatePost(1, { categories: [7], tags: [3], taxonomies: { genre: [] } });
  assert.deepEqual(post.categories, [7]);
  assert.deepEqual(post.tags, [3]);
  assert.deepEqual(post.taxonomies, { category: [7], post_tag: [3], genre: [] });
  assert.deepEqual(post.restFields.topics, [7]);
});

test("Deletion rejects receipts from other plugins and posts that remain published", async () => {
  const wp = createWordPress({
    /** 模拟结构完整但没有确认目标操作的响应。 */
    async request({ path }) {
      return {
        data: path.includes("plugins/") ? { deleted: true, previous: { plugin: "b/b" } } : { id: 1, status: "publish" },
      };
    },
  });
  await assert.rejects(wp.deletePlugin("a/a", true), /not confirmed/);
  await assert.rejects(wp.deletePost(1), /trash/);
  await assert.rejects(wp.deleteMedia(1), /trash/);
});

test("Dynamic routes use the full namespace for uniqueness and isolate internal indexes", async () => {
  const calls = [];
  const wp = createWordPress({
    /** 记录命名空间和集合名，返回与请求编号一致的对象。 */
    async request({ path }) {
      calls.push(path);
      return { data: { id: 9 } };
    },
  });
  assert.equal("getRestCandidates" in wp, false);
  assert.equal("getRestCandidates" in wp.registry, false);
  const book = wp.registerPostType("book", { showInRest: true, restNamespace: "lib/v1", restBase: "posts" });
  const genre = wp.registerTaxonomy("genre", [], { showInRest: true, restNamespace: "tax/v1", restBase: "posts" });
  await wp.getPost(9, "book");
  await wp.getTerm(9, "genre");
  await wp.getPost(9);
  assert.deepEqual(calls, ["lib/v1/posts/9", "tax/v1/posts/9", "wp/v2/posts/9"]);
  genre.restNamespace = "LIB/v1";
  await assert.rejects(wp.getPost(9, "book"), /Duplicate REST route/);
  genre.restNamespace = "tax/v1";
  book.restNamespace = "wp/v2";
  assert.throws(() => wp.rest.resolve("post", "book"), /Duplicate REST route/);
  book.restNamespace = "books/../v1";
  await assert.rejects(wp.getPost(9, "book"), /Invalid REST namespace/);
  book.restNamespace = "books/v2";
  await wp.getPost(9, "book");
  assert.equal(calls[3], "books/v2/posts/9");
});

test("Unconfirmed trash operations fail without escalating to permanent deletion", async () => {
  const wp = createWordPress({
    /** 仅返回编号，模拟服务端缺少回收状态。 */
    async request({ query }) {
      assert.equal(query.force, false);
      return { data: { id: 3 } };
    },
  });
  await assert.rejects(wp.deletePage(3), /trash/);
  await assert.rejects(wp.deleteMedia(3), /trash/);
});

test("Legacy update signatures, non-plain objects and invalid queries fail before dispatch", async () => {
  const wp = createWordPress({
    /** 非法输入不应触发网络请求。 */
    async request() {
      assert.fail("Unexpected request");
    },
  });
  await assert.rejects(wp.updatePost({ id: 1, title: "Legacy signature" }), /id and fields/);
  await assert.rejects(wp.updateTerm({ id: 1, name: "Legacy signature" }), /id and fields/);
  await assert.rejects(wp.updatePost(1, new Date()), /post data/);
  await assert.rejects(wp.updateTerm(1, { meta: { field: new Map() } }), /Invalid JSON/);
  await assert.rejects(wp.getTerms({ perPage: "2" }), /per page/);
  await assert.rejects(wp.getTerms({ taxonomy: null }), /single/);
  await assert.rejects(wp.getPosts({ type: ["post"] }), /single/);
});

test("Custom taxonomy fields use the same mapping for creation, reads, pagination and iteration", async () => {
  const wp = createWordPress({
    /** 同时模拟单条结果和仅含一条记录的集合。 */
    async request({ path, method, query }) {
      const row = { id: 1, genres: [4] };
      if (method === "POST" || path.endsWith("/1")) return { data: row };
      assert.equal(query.genres, "4");
      return { data: [row], pagination: { total: 1, totalPages: 1 } };
    },
  });
  wp.registerTaxonomy("genre", "post", { restBase: "genres", showInRest: true });
  const args = { taxQuery: [{ taxonomy: "genre", terms: ["4"] }] };
  const created = await wp.createPost({ taxonomies: { genre: [4] } });
  const single = await wp.getPost(1);
  const { items } = await wp.getPosts(args);
  const stream = await Array.fromAsync(wp.iteratePosts(args));
  assert.equal(stream.length, 1);
  for (const item of [created, single, ...items, ...stream]) assert.deepEqual(item.taxonomies.genre, [4]);
});
