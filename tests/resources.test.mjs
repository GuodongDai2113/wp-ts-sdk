import assert from "node:assert/strict";
import { test } from "node:test";
import { createWordPress, WordPressClient, Post, Term, postFromRest, termFromRest } from "@jellydai/wp-ts-sdk";

test("Remote objects omit missing fields and preserve zeros, raw fields and local initialization behavior", () => {
  const post = postFromRest({ id: 1, title: { raw: "" }, parent: 0, extra: false, meta: { rating: 0 } });
  assert.ok(post instanceof Post);
  assert.equal(post.title, "");
  assert.equal(post.parent, 0);
  assert.equal(post.meta.rating, 0);
  assert.equal(post.restFields.extra, false);
  assert.equal(post.tags, undefined);
  const linked = postFromRest({ id: 2, categories: [3], tags: [] });
  assert.deepEqual(linked.tags, []);
  linked.categories.push(5);
  assert.deepEqual(linked.restFields.categories, [3]);
  for (const key of ["author", "status", "password", "commentStatus", "restFields"])
    assert.equal(Object.hasOwn(post.toObject(), key), false);
  const term = termFromRest({ id: 2, count: 0, meta: { key: false } });
  assert.equal(term.count, 0);
  assert.equal(term.meta.key, false);
  assert.equal(term.parent, undefined);
  assert.equal(new Term({ id: 1 }).parent, 0);
  assert.equal(new Post({ id: 1 }).status, "publish");
});

test("Site extensions stay isolated and metadata operations follow registered post and term routes", async () => {
  const calls = [];
  const transport = {
    /** 模拟服务端返回的元数据和自定义字段。 */
    async request(input) {
      calls.push(input);
      return { data: { id: 4, meta: { flag: false, count: 0, empty: "" } } };
    },
  };
  const wp = createWordPress(transport);
  const external = wp.extend(({ registry, client }) => {
    registry.registerPostType("book", { restBase: "books", showInRest: true });
    registry.registerTaxonomy("genre", "book", { restBase: "genres", showInRest: true });
    return {
      /** 扩展自行决定自定义路由，不修改通用接口。 */
      info: () => client.request({ method: "GET", path: "example/v1/info" }),
    };
  });
  await external.info();
  assert.equal(calls.at(-1).path, "example/v1/info");
  assert.equal(createWordPress(transport).postTypeExists("book"), false);
  assert.equal(await wp.getPostMeta(4, "flag", "book", "edit"), false);
  assert.equal(calls.at(-1).path, "wp/v2/books/4");
  assert.equal(calls.at(-1).query.context, "edit");
  assert.equal(await wp.getPostMeta(4, "missing"), undefined);
  assert.equal(await wp.getTermMeta(4, "empty", "genre"), "");
  assert.equal(calls.at(-1).path, "wp/v2/genres/4");
  assert.equal((await wp.getTermMeta(4)).count, 0);
  await wp.updatePostMeta(4, "tags", [2, 3], "book");
  assert.deepEqual(calls.at(-1).body, { meta: { tags: [2, 3] } });
  await wp.updateTermMeta(4, "flag", false, "genre");
  assert.deepEqual(calls.at(-1).body, { meta: { flag: false } });
  await wp.deletePostMeta(4, "rating", "book");
  assert.deepEqual(calls.at(-1).body, { meta: { rating: null } });
  await wp.deleteTermMeta(4, "flag", "genre");
  assert.deepEqual(calls.at(-1).body, { meta: { flag: null } });
  await assert.rejects(wp.updatePostMeta(4, "flag", undefined));
  await assert.rejects(wp.deleteTermMeta(4, " "));
  const count = calls.length;
  await assert.rejects(wp.updatePostMeta(4, "rating", NaN), /Invalid JSON/);
  await assert.rejects(wp.updateTerm(4, { meta: { values: [Infinity] } }), /Invalid JSON/);
  assert.equal(calls.length, count);
});

test("Collections support page and offset iteration with stable filters and early exit", async () => {
  const calls = [];
  const wp = createWordPress({
    /** 模拟五条记录并按实际页码或偏移量切片。 */
    async request({ query }) {
      calls.push(query);
      const start = query.offset ?? (query.page - 1) * 2;
      const data = [1, 2, 3, 4, 5].slice(start, start + 2).map((id) => ({ id }));
      return { data, pagination: { total: 5, totalPages: 3 } };
    },
  });
  const terms = await Array.fromAsync(wp.iterateTerms({ page: 2, perPage: 2, hideEmpty: false }));
  assert.deepEqual(
    terms.map((term) => term.id),
    [3, 4, 5],
  );
  assert.deepEqual(
    calls.map((q) => q.page),
    [2, 3],
  );
  assert.ok(calls.every((q) => q.hide_empty === false && q.per_page === 2));
  calls.length = 0;
  assert.equal((await Array.fromAsync(wp.iterateTerms({ taxonomy: "post_tag", offset: 1, perPage: 2 }))).length, 4);
  assert.deepEqual(
    calls.map((q) => q.offset),
    [1, 3],
  );
  assert.ok(calls.every((q) => q.page === undefined));
  await assert.rejects(wp.getTerms({ offset: 0, page: 2 }));
  await assert.rejects(wp.getTerms({ offset: -1 }));
  await assert.rejects(wp.getTerms({ page: 0 }));
  calls.length = 0;
  for await (const post of wp.iteratePosts({ perPage: 2 })) {
    assert.equal(post.id, 1);
    break;
  }
  assert.equal(calls.length, 1);
  assert.equal((await Array.fromAsync(wp.rest.iterate({ target: wp.rest.resolve("post", "post") }))).length, 5);
  assert.equal((await Array.fromAsync(wp.iterateMedia({ perPage: 2 }))).length, 5);
});

test("Media uploads use multipart boundaries and support reads, edits, associations and explicit permanent deletion", async () => {
  const requests = [];
  const wp = createWordPress(
    new WordPressClient({
      /** 使用虚拟站点和默认请求头验证表单覆盖行为。 */
      baseUrl: "https://example.invalid",
      /** 模拟业务程序指定的默认 JSON 请求头。 */
      defaultHeaders: { "Content-Type": "application/json" },
      /** 通过 Web Request 检查实际序列化后的 HTTP 内容。 */
      async fetchImplementation(url, init) {
        requests.push(new Request(url, init));
        if (init.method === "DELETE" && new URL(url).searchParams.get("force") === "true")
          return Response.json({ deleted: true, previous: { id: 8 } });
        if (init.method === "DELETE") return Response.json({ id: 8, status: "trash" });
        return Response.json({ id: 8, source_url: "https://example.invalid/photo.png", post: 1 });
      },
    }),
  );
  const file = new Blob(["sample"], { type: "image/png" });
  const media = await wp.uploadMedia(file, "photo.png", {
    altText: "Example",
    post: 1,
    generateSubSizes: false,
    convertFormat: true,
  });
  assert.equal(media.id, 8);
  const upload = requests.at(-1);
  assert.equal(new URL(upload.url).pathname, "/wp-json/wp/v2/media");
  assert.match(upload.headers.get("content-type"), /multipart\/form-data; boundary=/);
  const form = await upload.formData();
  assert.equal(form.get("file").name, "photo.png");
  assert.equal(await form.get("file").text(), "sample");
  assert.equal(form.get("alt_text"), "Example");
  assert.equal(form.get("post"), "1");
  assert.equal(form.get("generate_sub_sizes"), "false");
  assert.equal(form.get("convert_format"), "true");
  assert.equal((await wp.getMedia(8)).id, 8);
  assert.equal((await wp.getPost(8, "attachment")).parent, 1);
  await wp.updateMedia(8, { altText: "", post: 0 });
  assert.deepEqual(await requests.at(-1).json(), { alt_text: "", post: 0 });
  await wp.updatePost(8, { featuredMedia: media.id });
  assert.deepEqual(await requests.at(-1).json(), { featured_media: 8 });
  assert.equal((await wp.deleteMedia(8)).status, "trash");
  assert.equal(requests.at(-1).method, "DELETE");
  assert.equal(new URL(requests.at(-1).url).searchParams.get("force"), "false");
  await wp.deleteMedia(8, true);
  assert.equal(new URL(requests.at(-1).url).searchParams.get("force"), "true");
  await assert.rejects(wp.uploadMedia(file, "../name"));
  await assert.rejects(wp.updateMedia(8, { file: "bad" }));
  await assert.rejects(wp.deleteMedia(0));
  assert.equal(requests.length, 7);
});
