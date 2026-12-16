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

test("层级分类偏移查询按需拼接相邻页，保留筛选和分页头", async () => {
  const { wp, calls } = categories();
  const result = await wp.get_terms({ taxonomy: "category", offset: 1, number: "2", hide_empty: false });
  assert.deepEqual(
    result.items.map((t) => t.term_id),
    [2, 3],
  );
  assert.deepEqual(result.pagination, { total: 5, totalPages: 3 });
  assert.deepEqual(
    calls.map((q) => q.page),
    [1, 2],
  );
  assert.ok(calls.every((q) => q.hide_empty === false));
  const target = wp.rest.resolve("taxonomy", "category");
  assert.deepEqual((await wp.rest.list({ target, offset: 4, per_page: 2, _fields: "id" })).items, [{ id: 5 }]);
  assert.equal(calls.at(-1)._fields, "id");
  assert.deepEqual((await wp.rest.list({ target, offset: 5, per_page: 2 })).items, []);
  assert.deepEqual((await wp.rest.list({ target, offset: 3 })).items, [{ id: 4 }, { id: 5 }]);
});

test("层级分类遍历每个服务端页只读一次，提前退出不预取", async () => {
  const { wp, calls } = categories();
  const data = await Array.fromAsync(wp.iterate_terms({ offset: 1, number: 2 }));
  assert.deepEqual(
    data.map((t) => t.term_id),
    [2, 3, 4, 5],
  );
  assert.deepEqual(
    calls.map((q) => q.page),
    [1, 2, 3],
  );
  calls.length = 0;
  const target = wp.rest.resolve("taxonomy", "category");
  for await (const row of wp.rest.iterate({ target, offset: 3, per_page: 2 })) {
    assert.equal(row.id, 4);
    break;
  }
  assert.deepEqual(
    calls.map((q) => q.page),
    [2],
  );
});

test("页码与偏移遍历跳过连续空页，短页按窗口大小推进", async () => {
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
    (await Array.fromAsync(wp.iterate_media({ per_page: 2 }))).map((x) => x.id),
    [2, 5],
  );
  assert.deepEqual(
    calls.map((q) => q.page),
    [1, 2, 3, 4, 5],
  );
  calls.length = 0;
  assert.deepEqual(
    (await Array.fromAsync(wp.iterate_posts({ offset: 0, posts_per_page: 2 }))).map((x) => x.ID),
    [2, 5],
  );
  assert.deepEqual(
    calls.map((q) => q.offset),
    [0, 2, 4, 6, 8],
  );
});

test("批处理分块与传输共用站点上限，断网后不重放", async () => {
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
    request: { path: "wp/v2/posts", method: "POST", body: { post_title: "测试" } },
  }));
  const result = await executeWordPressBatch(client, entries, "测试", (body) => body.id === 1, {
    maxItems: 26,
    requestBytes: 10000,
    totalBytes: 30000,
  });
  assert.deepEqual(calls, [26, 26]);
  assert.ok(result.slice(0, 26).every((x) => x.state === "succeeded"));
  assert.ok(result.slice(26, 52).every((x) => x.state === "unknown"));
  assert.equal(result[52].state, "not_executed");
});

test("永久删除核对原始编号、确认标志与快照，异常时不重试", async () => {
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
  assert.equal((await wp.wp_delete_term(7)).previous.id, 7);
  await assert.rejects(wp.wp_delete_post(7, "post", true), /not confirmed/);
  await assert.rejects(wp.delete_page(7, true), /not confirmed/);
  await assert.rejects(wp.delete_media(7, true), /not confirmed/);
  await assert.rejects(wp.delete_page(7, "false"), /Invalid force/);
  assert.equal((await wp.wp_delete_post(7)).status, "trash");
  assert.equal(replies.length, 0);
});

test("媒体类型和具体 MIME 按并集验证，拒绝未筛选结果与错误配置", async () => {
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
  assert.equal((await wp.get_media_items({ media_type: "image", mime_type: "video/mp4" })).items.length, 2);
  await assert.rejects(wp.get_media_items({ mime_type: "image/x-unknown" }), /MIME/);
  assert.throws(() => wp.update_site_settings({ email: "bad" }), /email/);
  assert.throws(() => wp.update_site_settings({ url: "file:///tmp" }), /url/);
  assert.throws(() => wp.get_plugins({ stats: "active" }), /Unsupported/);
  assert.equal(calls, 2);
});

test("按当前分类关联和注册顺序解析资源，独立命名空间不干扰文章字段", async () => {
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
  const genre = wp.register_taxonomy("genre", [], {
    rest_base: "genres",
    show_in_rest: true,
    rest_namespace: "example/v1",
    hierarchical: true,
  });
  wp.register_taxonomy("region", "book", { show_in_rest: true });
  wp.register_post_type("book", { show_in_rest: true, taxonomies: ["genre"], supports: ["post-formats"] });
  assert.deepEqual(wp.get_object_taxonomies("book"), ["genre", "region"]);
  assert.equal(
    wp.rest.resources().some((x) => x.wpName === "genre"),
    false,
  );
  assert.throws(() => wp.rest.resolve("taxonomy", "genre"), /namespace/);
  await wp.get_posts({ post_type: "book", tax_query: [{ taxonomy: "genre", terms: [2] }] });
  assert.equal(calls[0].query["genres[terms]"], "2");
  await wp.wp_insert_post({ post_type: "book", format: "aside", tax_input: { genre: [2] } });
  assert.deepEqual(calls[1].body, { format: "aside", genres: [2] });
  genre.object_type = [];
  assert.deepEqual(wp.get_object_taxonomies("book"), ["region"]);
  await assert.rejects(wp.wp_insert_post({ post_type: "book", tax_input: { genre: [] } }), /Unsupported taxonomy/);
  assert.equal(calls.length, 2);
});

test("自定义路由不能覆盖专用控制器或原生字段，动态调整后可重新解析", () => {
  const wp = createWordPress({
    async request() {
      assert.fail("不得发送请求");
    },
  });
  const book = wp.register_post_type("book", { rest_base: "Media" });
  book.show_in_rest = true;
  assert.throws(() => wp.rest.resolve("post", "book"), /Duplicate/);
  book.rest_base = "books";
  assert.equal(wp.rest.getConfig(wp.rest.resolve("post", "book")).route, "books");
  const genre = wp.register_taxonomy("genre", "book", { show_in_rest: true, rest_base: "guid" });
  assert.throws(() => wp.rest.resolve("post", "book"), /reserved/);
  genre.rest_base = "genres";
  assert.equal(wp.rest.getConfig(wp.rest.resolve("post", "book")).taxonomies.genre, "genres");
});

test("文章类型权限按单复数词根推导并保留显式覆盖", () => {
  const wp = createWordPress({
    async request() {
      assert.fail("不得发送请求");
    },
  });
  const type = wp.register_post_type("story", {
    capability_type: ["story", "stories"],
    map_meta_cap: true,
    capabilities: { edit_posts: "manage_stories" },
  });
  assert.equal(type.cap.edit_post, "edit_story");
  assert.equal(type.cap.edit_private_posts, "edit_private_stories");
  assert.equal(type.cap.create_posts, "manage_stories");
  assert.equal(wp.get_post_type_object("page").cap.publish_posts, "publish_pages");
});

test("写入前固定目标和分类参数，拒绝错误编号和类型的成功响应", async () => {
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
    data: { post_category: [3], meta_input: { nested: { flag: true } } },
  };
  const result = wp.rest.update(input);
  input.id = 8;
  input.data.post_category.push(4);
  input.data.meta_input.nested.flag = false;
  await result;
  assert.equal(calls[0].path, "wp/v2/posts/7");
  assert.deepEqual(calls[0].body, { categories: [3], meta: { nested: { flag: true } } });
  await assert.rejects(wp.wp_update_post({ ID: 7, post_title: "x" }), /Unexpected resource/);
  await assert.rejects(wp.wp_update_term({ term_id: 7, name: "x" }), /Unexpected resource/);
  await assert.rejects(wp.wp_insert_post({ format: "invalid" }), /Invalid post format/);
  assert.equal(calls.length, 3);
});
