import assert from "node:assert/strict";
import { test } from "node:test";
import { createWordPress, createController, executeWordPressBatch, WordPressClient } from "@jellydai/wp-ts-sdk";

test("Deletion validates resource types in trash responses and permanent deletion snapshots without retrying", async () => {
  const replies = [
    { id: 5, type: "page" },
    { deleted: true, previous: { id: 5, type: "page" } },
    { deleted: true, previous: { id: 5, taxonomy: "post_tag" } },
    { deleted: true, previous: { id: 5, type: "page" } },
  ];
  const calls = [];
  const wp = createWordPress({
    /** 每个请求返回一个编号正确但类型错误的资源。 */
    async request(input) {
      calls.push(input);
      return { data: replies.shift() };
    },
  });
  await assert.rejects(wp.deletePost(5), /Unexpected resource/);
  await assert.rejects(wp.deletePost(5, "post", true), /Unexpected resource/);
  await assert.rejects(wp.deleteTerm(5), /Unexpected resource/);
  await assert.rejects(wp.deleteMedia(5, true), /attachment type/);
  assert.deepEqual(
    calls.map((call) => call.query.force),
    [false, true, true, true],
  );
});

test("Page and offset iterators stop at the first invalid pagination count", async () => {
  for (const key of ["total", "totalPages"]) {
    for (const invalid of [NaN, Infinity, -1, 0.5, Number.MAX_SAFE_INTEGER + 1, null, "2"]) {
      let calls = 0;
      const wp = createWordPress({
        /** 设置调用次数上限，防止回归时测试陷入无限遍历。 */
        async request() {
          assert.equal(++calls, 1);
          return { data: [], pagination: { total: 4, totalPages: 2, [key]: invalid } };
        },
      });
      const args = key === "total" ? { offset: 0, perPage: 2 } : { page: 1 };
      await assert.rejects(wp.iteratePosts(args).next(), /pagination/);
      assert.equal(calls, 1);
    }
  }
});

test("Controllers respect namespaces and methods, map declared fields and preserve extension keys", async () => {
  const calls = [];
  const wp = createWordPress({
    /** 返回插件端点使用的服务端字段。 */
    async request(input) {
      calls.push(input);
      const row = { id: 7, display_name: "Example", meta: { keep_me: 1 }, menu_order: 3 };
      return { data: input.path.endsWith("/7") ? row : [row], pagination: { total: 1, totalPages: 1 } };
    },
  });
  const api = wp.rest.controller({
    namespace: "demo/v1",
    route: "books",
    methods: ["GET", "POST"],
    fields: { displayName: "display_name" },
    queryFields: { inStock: "in_stock" },
    orderFields: { displayName: "display_name" },
  });
  const result = await api.page({ perPage: 5, inStock: false, orderBy: "displayName" });
  assert.deepEqual(result.items, [{ id: 7, displayName: "Example", meta: { keep_me: 1 }, menu_order: 3 }]);
  assert.equal(calls[0].path, "demo/v1/books");
  assert.deepEqual(calls[0].query, { per_page: 5, in_stock: false, orderby: "display_name" });
  await api.post({ displayName: "Title", meta: { keep_me: false } }, "7");
  assert.equal(calls[1].path, "demo/v1/books/7");
  assert.deepEqual(calls[1].body, { display_name: "Title", meta: { keep_me: false } });
  await assert.rejects(api.delete(7, true), /Unsupported controller method/);
  await assert.rejects(api.get("../users"), /Invalid controller path/);
  await assert.rejects(api.get("%2e%2e/users"), /Invalid controller path/);
  await assert.rejects(api.post({ displayName: "One", display_name: "Two" }), /Conflicting/);
  assert.equal(calls.length, 2);
});

test("Field collisions fail in either key order, including nested media sizes", async () => {
  const replies = [
    { menu_order: 1, menuOrder: 2 },
    { menuOrder: 2, menu_order: 1 },
  ];
  const api = createController(
    {
      /** 调换响应字段顺序模拟两种插件冲突。 */
      async request() {
        return { data: replies.shift() };
      },
    },
    { route: "menu-items", fields: { menuOrder: "menu_order" } },
  );
  await assert.rejects(api.get("1"), /Conflicting/);
  await assert.rejects(api.get("1"), /Conflicting/);
  const wp = createWordPress({
    /** 保持尺寸名不变，在同一尺寸内提供冲突字段。 */
    async request() {
      return { data: { id: 1, media_details: { sizes: { my_size: { sourceUrl: "a", source_url: "b" } } } } };
    },
  });
  await assert.rejects(wp.getMedia(1), /Conflicting/);
});

test("Resource capabilities govern filters and writes and reject fields from other resources", async () => {
  const calls = [];
  const wp = createWordPress({
    /** 记录已成功通过资源能力校验的集合请求。 */
    async request(input) {
      calls.push(input);
      return { data: [], pagination: { total: 0, totalPages: 0 } };
    },
  });
  const book = wp.registerPostType("book", { showInRest: true, restBase: "books", supports: ["page-attributes"] });
  const target = wp.rest.resolve("post", "book");
  const term = wp.rest.resolve("taxonomy", "category");
  assert.equal(wp.rest.getConfig(target).capabilities.menuOrder, true);
  await wp.rest.list({ target, menuOrder: 0 });
  assert.equal(calls[0].query.menu_order, 0);
  book.supports = [];
  await assert.rejects(wp.rest.list({ target, menuOrder: 0 }), /menuOrder/);
  await assert.rejects(wp.rest.create({ target, data: { menuOrder: 1 } }), /menuOrder/);
  await assert.rejects(wp.rest.list({ target: term, sticky: true }), /Unsupported/);
  await assert.rejects(wp.rest.list({ target, hideEmpty: false }), /Unsupported/);
  await assert.rejects(wp.rest.update({ target, id: undefined, data: { title: "Missing ID" } }), /Resource id/);
  assert.equal(calls.length, 1);
});

test("Batch confirmation errors preserve known results and remaining responses while stopping later chunks", async () => {
  let calls = 0;
  const client = new WordPressClient({
    baseUrl: "https://example.invalid",
    /** 第一块的三条操作已全部到达服务端。 */
    async fetchImplementation() {
      calls++;
      return Response.json({ responses: [1, 2, 3].map((id) => ({ status: 201, body: { id } })) }, { status: 207 });
    },
  });
  const entries = [1, 2, 3, 4].map((id) => ({
    request: { method: "POST", path: "wp/v2/posts", body: { title: String(id) } },
  }));
  const result = await executeWordPressBatch(
    client,
    entries,
    "Post",
    (body) => {
      if (body.id === 2) throw new Error("Could not confirm the response");
      return true;
    },
    { maxItems: 3, requestBytes: 500, totalBytes: 2000 },
  );
  assert.deepEqual(
    result.map((item) => item.state),
    ["succeeded", "unknown", "succeeded", "notExecuted"],
  );
  assert.equal(calls, 1);
});

test("Plugins restrict writable fields and iterators preserve filters without prefetching on early exit", async () => {
  const calls = [];
  const api = createController(
    {
      /** 每次仅返回一项，模拟仍存在后续页的接口。 */
      async request(input) {
        calls.push(input);
        return { data: [{ id: 7 }], pagination: { total: 5, totalPages: 5 } };
      },
    },
    {
      namespace: "demo/v1",
      route: "books",
      methods: ["GET", "POST"],
      fields: { coverId: "cover_id" },
      writable: ["coverId"],
    },
  );
  await assert.rejects(api.post({ cover_id: 8 }), /Unsupported write field/);
  await assert.rejects(api.post({ status: "publish" }), /Unsupported write field/);
  const filters = { perPage: 1, offset: 1, include: [7, 8] };
  const rows = api.iterate(filters);
  filters.include.push(9);
  for await (const row of rows) {
    assert.equal(row.id, 7);
    break;
  }
  assert.equal(calls.length, 1);
  assert.equal(calls[0].query.offset, 1);
  assert.equal(calls[0].query.page, undefined);
  assert.deepEqual(calls[0].query.include, [7, 8]);
});
