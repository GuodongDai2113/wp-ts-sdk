import assert from "node:assert/strict";
import { test } from "node:test";
import { createWordPress, WordPressClient, WP_Post, WP_Term, postFromRest, termFromRest } from "@jellydai/wp-ts-sdk";

test("远程对象省略未知字段，保留零值、原始字段和本地初始化语义", () => {
  const post = postFromRest({ id: 1, title: { raw: "" }, parent: 0, extra: false, meta: { rating: 0 } });
  assert.ok(post instanceof WP_Post);
  assert.equal(post.post_title, "");
  assert.equal(post.post_parent, 0);
  assert.equal(post.meta.rating, 0);
  assert.equal(post.rest_fields.extra, false);
  assert.equal(post.tag_ids, undefined);
  const linked = postFromRest({ id: 2, categories: [3], tags: [] });
  assert.deepEqual(linked.tag_ids, []);
  linked.post_category.push(5);
  assert.deepEqual(linked.rest_fields.categories, [3]);
  for (const key of ["post_author", "post_status", "post_password", "comment_status", "rest_fields"])
    assert.equal(Object.hasOwn(post.to_array(), key), false);
  const term = termFromRest({ id: 2, count: 0, meta: { key: false } });
  assert.equal(term.count, 0);
  assert.equal(term.meta.key, false);
  assert.equal(term.parent, undefined);
  assert.equal(new WP_Term({ term_id: 1 }).parent, 0);
  assert.equal(new WP_Post({ ID: 1 }).post_status, "publish");
});

test("站点扩展隔离，文章与分类元数据按注册路由读取、更新和重置", async () => {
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
    registry.register_post_type("book", { rest_base: "books", show_in_rest: true });
    registry.register_taxonomy("genre", "book", { rest_base: "genres", show_in_rest: true });
    return {
      /** 扩展自行决定自定义路由，不修改通用接口。 */
      info: () => client.request({ method: "GET", path: "example/v1/info" }),
    };
  });
  await external.info();
  assert.equal(calls.at(-1).path, "example/v1/info");
  assert.equal(createWordPress(transport).post_type_exists("book"), false);
  assert.equal(await wp.get_post_meta(4, "flag", "book", "edit"), false);
  assert.equal(calls.at(-1).path, "wp/v2/books/4");
  assert.equal(calls.at(-1).query.context, "edit");
  assert.equal(await wp.get_post_meta(4, "missing"), undefined);
  assert.equal(await wp.get_term_meta(4, "empty", "genre"), "");
  assert.equal(calls.at(-1).path, "wp/v2/genres/4");
  assert.equal((await wp.get_term_meta(4)).count, 0);
  await wp.update_post_meta(4, "tags", [2, 3], "book");
  assert.deepEqual(calls.at(-1).body, { meta: { tags: [2, 3] } });
  await wp.update_term_meta(4, "flag", false, "genre");
  assert.deepEqual(calls.at(-1).body, { meta: { flag: false } });
  await wp.delete_post_meta(4, "rating", "book");
  assert.deepEqual(calls.at(-1).body, { meta: { rating: null } });
  await wp.delete_term_meta(4, "flag", "genre");
  assert.deepEqual(calls.at(-1).body, { meta: { flag: null } });
  await assert.rejects(wp.update_post_meta(4, "flag", undefined));
  await assert.rejects(wp.delete_term_meta(4, " "));
  const count = calls.length;
  await assert.rejects(wp.update_post_meta(4, "rating", NaN), /Invalid JSON/);
  await assert.rejects(wp.wp_update_term({ term_id: 4, meta_input: { values: [Infinity] } }), /Invalid JSON/);
  assert.equal(calls.length, count);
});

test("集合按页或偏移量遍历，保留筛选条件并支持提前退出", async () => {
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
  const terms = await Array.fromAsync(wp.iterate_terms({ paged: 2, number: 2, hide_empty: false }));
  assert.deepEqual(
    terms.map((term) => term.term_id),
    [3, 4, 5],
  );
  assert.deepEqual(
    calls.map((q) => q.page),
    [2, 3],
  );
  assert.ok(calls.every((q) => q.hide_empty === false && q.per_page === 2));
  calls.length = 0;
  assert.equal((await Array.fromAsync(wp.iterate_terms({ taxonomy: "post_tag", offset: 1, number: 2 }))).length, 4);
  assert.deepEqual(
    calls.map((q) => q.offset),
    [1, 3],
  );
  assert.ok(calls.every((q) => q.page === undefined));
  await assert.rejects(wp.get_terms({ offset: 0, paged: 2 }));
  await assert.rejects(wp.get_terms({ offset: -1 }));
  await assert.rejects(wp.get_terms({ paged: 0 }));
  calls.length = 0;
  for await (const post of wp.iterate_posts({ posts_per_page: 2 })) {
    assert.equal(post.ID, 1);
    break;
  }
  assert.equal(calls.length, 1);
  assert.equal((await Array.fromAsync(wp.rest.iterate({ target: wp.rest.resolve("post", "post") }))).length, 5);
  assert.equal((await Array.fromAsync(wp.iterate_media({ per_page: 2 }))).length, 5);
});

test("媒体使用带边界的表单上传，支持读取、编辑、关联和显式永久删除", async () => {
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
        return Response.json({ id: 8, source_url: "https://example.invalid/photo.png", post: 1 });
      },
    }),
  );
  const file = new Blob(["sample"], { type: "image/png" });
  const media = await wp.upload_media(file, "photo.png", {
    alt_text: "示例",
    post: 1,
    generate_sub_sizes: false,
    convert_format: true,
  });
  assert.equal(media.id, 8);
  const upload = requests.at(-1);
  assert.equal(new URL(upload.url).pathname, "/wp-json/wp/v2/media");
  assert.match(upload.headers.get("content-type"), /multipart\/form-data; boundary=/);
  const form = await upload.formData();
  assert.equal(form.get("file").name, "photo.png");
  assert.equal(await form.get("file").text(), "sample");
  assert.equal(form.get("alt_text"), "示例");
  assert.equal(form.get("post"), "1");
  assert.equal(form.get("generate_sub_sizes"), "false");
  assert.equal(form.get("convert_format"), "true");
  assert.equal((await wp.get_media(8)).id, 8);
  assert.equal((await wp.get_post(8, "attachment")).post_parent, 1);
  await wp.update_media(8, { alt_text: "", post: 0 });
  assert.deepEqual(await requests.at(-1).json(), { alt_text: "", post: 0 });
  await wp.wp_update_post({ ID: 8, featured_media: media.id });
  assert.deepEqual(await requests.at(-1).json(), { featured_media: 8 });
  await wp.delete_media(8);
  assert.equal(requests.at(-1).method, "DELETE");
  assert.equal(new URL(requests.at(-1).url).searchParams.get("force"), "false");
  await wp.delete_media(8, true);
  assert.equal(new URL(requests.at(-1).url).searchParams.get("force"), "true");
  await assert.rejects(wp.upload_media(file, "../name"));
  await assert.rejects(wp.update_media(8, { file: "bad" }));
  await assert.rejects(wp.delete_media(0));
  assert.equal(requests.length, 7);
});
