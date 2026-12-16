/**
 * 仅手动运行的本机 WordPress 集成测试，避免默认单元测试依赖站点或账号。
 * 执行 npm run test:integration。
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { baseUrl, communication, localSite } from "./jd-local-client.mjs";
import { WordPressClient, WordPressError } from "@jellydai/wp-ts-sdk/client";

import { createWordPress } from "@jellydai/wp-ts-sdk/includes";

const client = new WordPressClient({ baseUrl, communication });

test("The REST index advertises the site URL, application passwords and batch protocol", async () => {
  const { status, data } = await client.request({ method: "GET", path: "" });
  assert.equal(status, 200);
  assert.equal(data.home, baseUrl);
  assert.ok(data.authentication["application-passwords"]);
  const requests = data.routes["/batch/v1"].endpoints[0].args.requests;
  assert.equal(requests.maxItems, 25);
  assert.deepEqual(requests.items.properties.method.enum, ["POST", "PUT", "PATCH", "DELETE"]);
});

test("All three permalink modes find the same category with PHP array parameters", async () => {
  const path = "wp/v2/categories";
  const initial = await client.request({ method: "GET", path, query: { _fields: "id", per_page: 1 } });
  const id = initial.data[0]?.id;
  assert.ok(id > 0);
  for (const mode of ["pretty", "index", "query"]) {
    const site = new WordPressClient({ baseUrl, communication, route: { mode } });
    const result = await site.request({ method: "GET", path, query: { include: [id], _fields: ["id"] } });
    assert.deepEqual(result.data, [{ id }]);
    assert.deepEqual(result.pagination, { total: 1, totalPages: 1 });
  }
});

test("One client switches between authenticated and anonymous access and sends credentials only to the local site", async () => {
  const site = await localSite();
  const request = { method: "GET", path: "wp/v2/users/me", query: { _fields: "id" } };
  const first = await site.request(request);
  assert.ok(first.data.id > 0);
  await assert.rejects(site.request({ ...request, authenticated: false }), {
    status: 401,
    wordpressCode: "rest_not_logged_in",
  });
  assert.deepEqual((await site.request(request)).data, first.data);
});

test("Media pagination uses response headers and allows empty pages after visibility filtering", async () => {
  const path = "wp/v2/media";
  const query = { per_page: 1, _fields: "id" };
  const result = await client.request({ method: "GET", path, query });
  assert.ok(Array.isArray(result.data) && result.data.length <= 1);
  assert.ok(Number.isSafeInteger(result.pagination.total));
  assert.equal(result.pagination.totalPages, result.pagination.total);
  const head = await client.request({ method: "HEAD", path, query });
  assert.equal(head.data, undefined);
  assert.deepEqual(head.pagination, result.pagination);
  const options = await client.request({ method: "OPTIONS", path });
  assert.ok(options.data.methods.includes("GET"));
});

test("Validation errors preserve the WordPress error code and sanitized URL", async () => {
  await assert.rejects(client.request({ method: "GET", path: "wp/v2/posts", query: { per_page: 0 } }), (error) => {
    assert.ok(error instanceof WordPressError);
    assert.equal(error.wordpressCode, "rest_invalid_param");
    assert.equal(error.status, 400);
    assert.equal(error.details.url, baseUrl + "/wp-json/wp/v2/posts");
    return true;
  });
});

test("Anonymous batches distinguish validation aborts from individual failures using invalid IDs and missing routes", async () => {
  const items = ["wp/v2/posts/0", "wp/v2/wp-ts-missing-route"].map((path) => ({
    id: path,
    request: { method: "POST", path, authenticated: false },
  }));
  for (const validation of ["normal", "require-all-validate"]) {
    const result = await client.batch(items, { validation });
    assert.equal(result.failed, 2);
    assert.equal(result.items[1].error.wordpressCode, "rest_no_route");
    if (validation === "normal") assert.equal(result.items[0].error.wordpressCode, "rest_post_invalid_id");
    else assert.equal(result.items[0].error.code, "BATCH_VALIDATION_ABORTED");
  }
});

test("Hierarchical term offsets allow empty results at the end and media iteration finds the first visible item", async () => {
  const wp = createWordPress(client);
  const categories = await wp.getTerms({ taxonomy: "category", perPage: 1, hideEmpty: false });
  const end = await wp.getTerms({
    taxonomy: "category",
    perPage: 1,
    hideEmpty: false,
    offset: categories.pagination.total,
  });
  assert.deepEqual(end.items, []);
  const visible = await wp.getMediaItems({ perPage: 10 });
  if (visible.items.length) {
    const iterator = wp.iterateMedia({ perPage: 1 });
    try {
      assert.equal((await iterator.next()).value?.id, visible.items[0].id);
    } finally {
      await iterator.return();
    }
  }
});

test("Authenticated reads cover menus, settings, themes, plugins, taxonomies and post statuses", async () => {
  const wp = createWordPress(await localSite());
  assert.ok(Array.isArray((await wp.getMenus()).items));
  assert.ok(Array.isArray((await wp.getMenuItems()).items));
  assert.equal(typeof (await wp.getMenuLocations()), "object");
  assert.ok(Array.isArray(await wp.getPlugins()));
  assert.equal((await wp.getActiveTheme())?.status, "active");
  assert.equal(typeof (await wp.getSiteSettings()).title, "string");
  assert.ok((await wp.getRemoteTaxonomies()).category);
  assert.ok((await wp.getPostStatuses()).publish);
});

/** 仅在显式开启写入测试时创建带随机标记的临时对象，清理时再次核实归属。 */
test(
  "Live writes create, link, batch and delete drafts, hierarchical pages, categories and tags",
  {
    /** 常规集成测试默认不改变站点数据。 */
    skip: process.env.WP_TS_JD_WRITE !== "1",
  },
  async (t) => {
    const site = await localSite();
    const wp = createWordPress(site);
    const marker = "wp-ts-" + randomUUID();
    t.diagnostic(marker);
    const created = [];
    /** 只记录创建响应中已确认归属的编号，防止后续操作指向已有内容。 */
    function track(route, row) {
      const id = row.id;
      assert.ok(Number.isSafeInteger(id) && id > 0);
      assert.equal(row.title ?? row.name, marker + "-" + route);
      created.push({ route, id });
      t.diagnostic("created " + route + "/" + id);
      return id;
    }
    /** 使用编辑上下文核对原始标题或名称，不依赖可能改变的固定链接。 */
    async function verify(route, id) {
      const { data } = await site.request({
        method: "GET",
        path: "wp/v2/" + route + "/" + id,
        query: { context: "edit", _fields: "id,title,name" },
      });
      assert.equal(data.id, id);
      assert.equal(data.title?.raw ?? data.name, marker + "-" + route);
    }
    const failures = [];
    try {
      const category = track("categories", await wp.createTerm({ name: marker + "-categories" }));
      const tag = track("tags", await wp.createTerm({ taxonomy: "post_tag", name: marker + "-tags" }));
      const page = track("pages", await wp.createPage({ title: marker + "-pages", status: "draft" }));
      const child = track("pages", await wp.createPage({ title: marker + "-pages", status: "draft", parent: page }));
      assert.equal((await wp.getPage(child, "edit")).parent, page);
      await assert.rejects(wp.updatePage(page, { parent: child }), /cycle/);
      const id = track(
        "posts",
        await wp.createPost({
          status: "draft",
          title: marker + "-posts",
          categories: [category],
          tags: [tag],
          format: "aside",
        }),
      );
      const post = await wp.getPost(id, "post", "edit");
      assert.equal(post.status, "draft");
      assert.deepEqual(post.categories, [category]);
      assert.deepEqual(post.tags, [tag]);
      assert.equal(post.format, "aside");
      const updated = await wp.updatePost(id, { content: marker, tags: [], format: "standard" });
      assert.equal(updated.content, marker);
      assert.deepEqual(updated.tags, []);
      const batch = await site.batch(
        [
          { id: "post", request: { method: "POST", path: "wp/v2/posts/" + id, body: { tags: [tag] } } },
          {
            id: "term",
            request: { method: "POST", path: "wp/v2/categories/" + category, body: { description: marker } },
          },
        ],
        { validation: "require-all-validate" },
      );
      assert.equal(batch.succeeded, 2);
      assert.deepEqual((await wp.getPost(id, "post", "edit")).tags, [tag]);
      assert.equal((await wp.getTerm(category, "category", "edit")).description, marker);
      assert.equal((await wp.deletePost(id)).status, "trash");
    } catch (error) {
      failures.push(error);
    }
    for (const { route, id } of created.reverse()) {
      try {
        await verify(route, id);
        const result =
          route === "posts"
            ? await wp.deletePost(id, "post", true)
            : route === "pages"
              ? await wp.deletePage(id, true)
              : await wp.deleteTerm(id, route === "tags" ? "post_tag" : "category");
        assert.equal(result.previous.id, id);
        await assert.rejects(verify(route, id), { status: 404 });
        t.diagnostic("removed " + route + "/" + id);
      } catch (error) {
        failures.push(new Error("Cleanup " + route + "/" + id, { cause: error }));
      }
    }
    if (failures.length) throw new AggregateError(failures, "Check temporary records " + marker);
  },
);
