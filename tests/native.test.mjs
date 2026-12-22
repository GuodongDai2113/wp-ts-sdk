import test from "node:test";
import assert from "node:assert/strict";
import { offline, page } from "./offline.mjs";

/** 对照核心控制器的相对路径核对真实 Fetch 请求，避免由被测路由配置生成期望值。 */
function routes() {
  const {
    wp: { native: api },
    calls,
  } = offline(Array.from({ length: 240 }, () => ({})));
  let count = 0;
  /** 每项操作只能发送一次请求，参数中的路径相对于 wp-json。 */
  async function expect(method, path, action) {
    const result = await action;
    assert.equal(calls.length, count + 1, path);
    const call = calls[count++];
    assert.equal(call.method, method, path);
    assert.equal(call.url.pathname, "/blog/wp-json/" + path);
    assert.equal(result.status, 200);
    return call;
  }
  return { api, expect };
}

test("原生内容、分类、模板及版本子资源按父级路由发送", async () => {
  const { api, expect } = routes();
  const pairs = {
    posts: "posts",
    pages: "pages",
    comments: "comments",
    categories: "categories",
    tags: "tags",
    patternCategories: "wp_pattern_category",
    menus: "menus",
    menuItems: "menu-items",
    blocks: "blocks",
    navigation: "navigation",
    templates: "templates",
    templateParts: "template-parts",
    media: "media",
    users: "users",
    plugins: "plugins",
    fontFamilies: "font-families",
    widgets: "widgets",
  };
  for (const [key, route] of Object.entries(pairs)) {
    const base = "wp/v2/" + route;
    const resource = api[key];
    const id =
      { templates: "theme//home", templateParts: "theme//header", plugins: "hello/hello", widgets: "text-2" }[key] ?? 9;
    await expect("GET", base, resource.list());
    await expect("GET", base + "/" + id, resource.get(id));
    await expect(
      "POST",
      base,
      resource.create(
        {
          users: { username: "test", email: "test@example.com", password: "example" },
          media: { url: "https://example.org/image.jpg" },
          fontFamilies: { font_family_settings: {} },
          widgets: { sidebar: "sidebar" },
        }[key] ?? { title: "test", name: "test", slug: "test" },
      ),
    );
    await expect(
      "POST",
      base + "/" + id,
      resource.update(
        id,
        key === "plugins"
          ? { status: "active" }
          : key === "fontFamilies"
            ? { font_family_settings: {} }
            : { title: "update" },
      ),
    );
    await expect(
      "DELETE",
      base + "/" + id,
      resource.delete(id, key === "users" ? { force: true, reassign: false } : { force: true }),
    );
    if (["posts", "pages", "blocks", "navigation", "templates", "templateParts"].includes(key)) {
      const versions = resource.revisions(id);
      const saves = resource.autosaves(id);
      await expect("GET", base + "/" + id + "/revisions", versions.list());
      await expect("GET", base + "/" + id + "/revisions/5", versions.get(5));
      const call = await expect("DELETE", base + "/" + id + "/revisions/5", versions.delete(5, true));
      assert.equal(call.url.searchParams.get("force"), "true");
      assert.throws(() => versions.delete(5, false));
      await expect("GET", base + "/" + id + "/autosaves", saves.list());
      await expect("GET", base + "/" + id + "/autosaves/5", saves.get(5));
      await expect("POST", base + "/" + id + "/autosaves", saves.create({ content: "x" }));
    }
  }
  const saves = api.menuItems.autosaves(3);
  await expect("GET", "wp/v2/menu-items/3/autosaves", saves.list());
  await expect("GET", "wp/v2/menu-items/3/autosaves/4", saves.get(4));
  await expect("POST", "wp/v2/menu-items/3/autosaves", saves.create({ title: "Menu" }));
  assert.equal(api.menuItems.revisions, undefined);
  await expect("GET", "wp/v2/users/me", api.users.get("me"));
  await expect("GET", "library/v1/books/3/revisions", api.postType("books", "library/v1").revisions(3).list());
  await expect("GET", "library/v1/genres", api.terms("genres", "library/v1").list());
  await expect("GET", "wp/v2/templates/lookup", api.templates.lookup({ slug: "home" }));
  await expect("GET", "wp/v2/template-parts/lookup", api.templateParts.lookup({ slug: "header" }));
  for (const [key, path, id] of [
    ["types", "types", "post"],
    ["statuses", "statuses", "draft"],
    ["taxonomies", "taxonomies", "category"],
    ["menuLocations", "menu-locations", "primary"],
    ["themes", "themes", "theme"],
    ["fontCollections", "font-collections", "local"],
    ["sidebars", "sidebars", "sidebar-1"],
    ["widgetTypes", "widget-types", "text"],
    ["iconCollections", "icon-collections", "core"],
  ]) {
    await expect("GET", "wp/v2/" + path, api[key].list());
    await expect("GET", "wp/v2/" + path + "/" + id, api[key].get(id));
  }
});

test("编辑器、字体、图片和站点工具路由", async () => {
  const { api: a, expect } = routes();
  for (const [key, route] of [
    ["icons", "icons"],
    ["blockTypes", "block-types"],
  ]) {
    await expect("GET", "wp/v2/" + route, a[key].list());
    await expect("GET", "wp/v2/" + route + "/core", a[key].inNamespace("core"));
    await expect("GET", "wp/v2/" + route + "/core/image", a[key].get("core/image"));
  }
  for (const [key, path] of Object.entries({
    search: "search",
    searchBlocks: "block-directory/search",
    searchPatterns: "pattern-directory/patterns",
    patterns: "block-patterns/patterns",
    registeredPatternCategories: "block-patterns/categories",
    viewConfig: "view-config",
    entityFields: "entity-fields",
    entityActions: "entity-actions",
  })) {
    await expect("GET", "wp/v2/" + path, a[key]({ search: "test", kind: "postType", name: "post", term: "test" }));
  }
  const input = { attributes: { count: 3, ids: [1, 2] } };
  const post = await expect("POST", "wp/v2/block-renderer/core/image", a.renderBlock("core/image", input));
  assert.deepEqual(JSON.parse(post.body), { ...input, context: "edit" });
  const get = await expect("GET", "wp/v2/block-renderer/core/image", a.renderBlock("core/image", input, "GET"));
  assert.equal(get.url.searchParams.get("context"), "edit");
  assert.equal(get.url.searchParams.get("attributes[ids][1]"), "2");
  await expect("GET", "wp-block-editor/v1/navigation-fallback", a.navigationFallback());
  await expect("GET", "wp-block-editor/v1/url-details", a.urlDetails("https://example.org"));
  await expect("GET", "wp-block-editor/v1/export", a.exportSite());
  const g = a.globalStyles;
  await expect("GET", "wp/v2/global-styles/themes/theme", g.theme("theme"));
  await expect("GET", "wp/v2/global-styles/themes/theme/variations", g.variations("theme"));
  await expect("GET", "wp/v2/global-styles/1", g.get(1));
  await expect("POST", "wp/v2/global-styles/1", g.update(1, { styles: {} }));
  await expect("GET", "wp/v2/global-styles/1/revisions", g.revisions(1).list());
  await expect("GET", "wp/v2/global-styles/1/revisions/2", g.revisions(1).get(2));
  const faces = a.fontFaces(1),
    base = "wp/v2/font-families/1/font-faces";
  await expect("GET", base, faces.list());
  await expect("GET", base + "/2", faces.get(2));
  const form = new FormData();
  form.set("file", new Blob(["data"]), "demo.png");
  form.set("font_face_settings", "{}");
  form.set("image_size", "thumbnail");
  assert.equal((await expect("POST", base, faces.create(form))).body, form);
  await expect("DELETE", base + "/2", faces.delete(2, { force: true }));
  await expect("POST", "wp/v2/sidebars/sidebar-1", a.sidebars.update("sidebar-1", { widgets: [] }));
  for (const method of ["encode", "render"])
    await expect("POST", "wp/v2/widget-types/text/" + method, a.widgetTypes[method]("text", {}));
  await expect("POST", "wp/v2/media/1/edit", a.media.edit(1, { src: "https://example.org/a.png" }));
  await expect("POST", "wp/v2/media/1/post-process", a.media.postProcess(1));
  assert.equal((await expect("POST", "wp/v2/media/1/sideload", a.media.sideload(1, form))).body, form);
  await expect("POST", "wp/v2/media/1/finalize", a.media.finalize(1));
  await expect("GET", "wp/v2/settings", a.settings.get());
  await expect("POST", "wp/v2/settings", a.settings.update({ title: "Hello" }));
  await expect("POST", "batch/v1", a.batch({ requests: [] }));
  await expect("GET", "wp-site-health/v1/directory-sizes", a.health.directorySizes());
  for (const test of [
    "background-updates",
    "loopback-requests",
    "https-status",
    "dotorg-communication",
    "authorization-header",
    "page-cache",
  ])
    await expect("GET", "wp-site-health/v1/tests/" + test, a.health.test(test));
  for (const method of ["embed", "proxy"])
    await expect("GET", "oembed/1.0/" + method, a.oembed[method]("https://example.org"));
});

test("远程应用密码和能力调用严格区分目标、方法及输入位置", async () => {
  const { api: a, expect } = routes();
  const passwords = a.applicationPasswords("me"),
    base = "wp/v2/users/me/application-passwords";
  await expect("GET", base, passwords.list());
  await expect("GET", base + "/introspect", passwords.introspect());
  await expect(
    "GET",
    base + "/12345678-1234-1234-1234-123456789abc",
    passwords.get("12345678-1234-1234-1234-123456789abc"),
  );
  await expect("POST", base, passwords.create("test"));
  await expect(
    "POST",
    base + "/12345678-1234-1234-1234-123456789abc",
    passwords.update("12345678-1234-1234-1234-123456789abc", "new"),
  );
  await expect(
    "DELETE",
    base + "/12345678-1234-1234-1234-123456789abc",
    passwords.delete("12345678-1234-1234-1234-123456789abc"),
  );
  assert.throws(() => passwords.deleteAll(false));
  assert.throws(() => passwords.delete(""));
  await expect("DELETE", base, passwords.deleteAll(true));
  const path = "wp-abilities/v1/abilities";
  await expect("GET", "wp-abilities/v1/categories", a.abilityCategories.list());
  await expect("GET", "wp-abilities/v1/categories/site", a.abilityCategories.get("site"));
  await expect("GET", path, a.abilities.list());
  await expect("GET", path + "/core/site", a.abilities.get("core/site"));
  for (const method of ["GET", "POST", "DELETE"]) {
    const call = await expect(method, path + "/core/site/run", a.abilities.run("core/site", method, { id: 12 }));
    if (method === "POST") assert.deepEqual(JSON.parse(call.body), { input: { id: 12 } });
    else assert.equal(call.url.searchParams.get("input[id]"), "12");
  }
});

test("发现站点、查询架构、保留分页并按需注册自定义资源", async () => {
  const index = { namespaces: ["wp/v2"], routes: { "/wp/v2/posts": {} } };
  const types = {
    book: {
      slug: "book",
      rest_base: "books",
      rest_namespace: "lib/v1",
      supports: { editor: true },
      taxonomies: ["genre"],
    },
    post: { slug: "post", rest_base: "override" },
    bad: { slug: "bad", rest_base: "../bad" },
    collision: { slug: "other", rest_base: "posts" },
    conflict: { slug: "duplicate", rest_base: "books", rest_namespace: "lib/v1" },
  };
  const taxes = { genre: { slug: "genre", rest_base: "genres", types: ["book"] } };
  const { wp, calls } = offline([
    index,
    index,
    index,
    index,
    {},
    new Response(null),
    types,
    taxes,
    page([{ id: 7 }], 20, 4),
  ]);
  const d = wp.native.discovery;
  await d.index();
  assert.equal(calls[0].url.pathname, "/blog/wp-json/");
  assert.ok(await d.hasNamespace("wp/v2"));
  assert.ok(await d.hasRoute("wp/v2/posts"));
  await d.namespace("lib/v1");
  await d.schema("wp/v2/comments");
  await d.head("wp/v2/posts");
  assert.deepEqual(
    calls.slice(3, 6).map((c) => c.method),
    ["GET", "OPTIONS", "HEAD"],
  );
  assert.deepEqual(await d.registerResources("edit"), { postTypes: ["book"], taxonomies: ["genre"] });
  assert.equal(wp.getPostType("book").restNamespace, "lib/v1");
  assert.equal(wp.getPostType("post").restBase, "posts");
  assert.ok(wp.getObjectTaxonomies("book").includes("genre"));
  const result = await wp.native.posts.list({
    _embed: ["author", "wp:term"],
    _fields: ["id", "_links", "_embedded"],
    page: 2,
  });
  assert.equal(calls[8].url.searchParams.get("_embed"), "author,wp:term");
  assert.equal(calls[8].url.searchParams.get("_fields"), "id,_links,_embedded");
  assert.deepEqual(result.pagination, { total: 20, totalPages: 4 });
});

test("媒体和菜单写入保留元数据及别名，用户和评论仅重置指定键", async () => {
  const { wp, calls } = offline([{ id: 2 }, { id: 2 }, { id: 2 }, { meta: { x: 1 } }, {}, {}, { meta: [] }, {}, {}]);
  const data = { slug: "example", meta: { nested: { a: 1 } } };
  await wp.updateMedia(2, data);
  await wp.uploadMedia(new Blob(["image"]), "test.png", data);
  await wp.updateMenuItem(2, { meta: { icon: "new" } });
  assert.deepEqual(JSON.parse(calls[0].body), data);
  assert.equal(calls[1].body.get("meta[nested][a]"), "1");
  assert.equal(calls[1].body.get("slug"), "example");
  assert.deepEqual(JSON.parse(calls[2].body), { meta: { icon: "new" } });
  assert.equal(await wp.native.userMeta.get(1, "x"), 1);
  await wp.native.userMeta.update(1, "x", false);
  await wp.native.userMeta.delete(1, "x");
  assert.deepEqual(await wp.native.commentMeta.get(1), {});
  await wp.native.commentMeta.update(1, "x", 3);
  await wp.native.commentMeta.delete(1, "x");
  assert.deepEqual(JSON.parse(calls[8].body), { meta: { x: null } });
  assert.throws(() => wp.native.commentMeta.update(1, " ", 1));
  await assert.rejects(wp.updateMedia(2, { meta: [] }));
  await assert.rejects(wp.uploadMedia(new Blob(["x"]), "x.png", { meta: { "bad]": 1 } }));
});

test("原生路由拒绝非法资源路径、方法与保留参数", async () => {
  const {
    wp: { native: a },
    calls,
  } = offline([]);
  assert.throws(() => a.posts.get(-1));
  assert.throws(() => a.icons.get("broken"));
  assert.throws(() => a.templates.get("no-separator"));
  assert.throws(() => a.templates.get("../x//home"));
  assert.throws(() => a.abilities.run("core/site", "PUT"));
  assert.throws(() => a.renderBlock("core/image", {}, "DELETE"));
  assert.throws(() => a.posts.list({ input: { "x]": 1 } }));
  assert.throws(() => a.posts.list({ _method: "POST" }));
  assert.equal(calls.length, 0);
});

test("会话认证仅用于已认证调用，流式下载保留字节限制并禁止重试", async () => {
  const { client, wp, calls } = offline(
    [
      {},
      {},
      new Response("abc"),
      new Response("abcd"),
      Response.json({ code: "denied", message: "test" }, { status: 403 }),
    ],
    { authentication: { cookie: "session=demo", nonce: "test" } },
  );
  await wp.native.users.get("me");
  assert.equal(calls[0].headers.get("cookie"), "session=demo");
  assert.equal(calls[0].headers.get("x-wp-nonce"), "test");
  await wp.native.search({ _embed: false }, { authenticated: false });
  assert.ok(!calls[1].headers.has("cookie") && !calls[1].headers.has("x-wp-nonce"));
  assert.ok(!calls[1].url.searchParams.has("_embed"));
  const bytes = [];
  const result = await client.download({ path: "wp-block-editor/v1/export" }, async (chunk) => {
    bytes.push(...chunk);
  });
  assert.equal(result.data, undefined);
  assert.deepEqual(bytes, [97, 98, 99]);
  await assert.rejects(
    client.download({ path: "demo", maxResponseBytes: 2 }, () => {}),
    { code: "RESPONSE_TOO_LARGE" },
  );
  await assert.rejects(
    client.download({ path: "demo" }, () => {}),
    /test/,
  );
  assert.equal(calls.length, 5);
});

test("下载等待下游写入期间仍可取消且不会重发", async () => {
  const { client, calls } = offline([new Response("body")], { communication: { retryAttempts: 2 } });
  const controller = new AbortController();
  const reason = new Error("cancel consumer");
  await assert.rejects(
    client.download({ path: "wp-block-editor/v1/export", signal: controller.signal }, () => {
      queueMicrotask(() => controller.abort(reason));
      return new Promise(() => {});
    }),
    (error) => error === reason,
  );
  assert.equal(calls.length, 1);
});

test("原生模板和嵌套过滤参数在普通固定链接模式下保持原值", async () => {
  const { wp, calls } = offline([{}, {}], { route: { mode: "query" } });
  await wp.native.templateParts.get("sub/theme//header");
  await wp.native.posts.list({ categories: { terms: [2, 4], operator: "AND" } });
  assert.equal(calls[0].url.searchParams.get("rest_route"), "/wp/v2/template-parts/sub/theme//header");
  assert.equal(calls[1].url.searchParams.get("categories[terms][0]"), "2");
  assert.equal(calls[1].url.searchParams.get("categories[operator]"), "AND");
});

test("font writes stringify native settings once and preserve caller data", async () => {
  const { wp, calls } = offline([{}, {}, {}]);
  const settings = { fontFamily: "Demo", name: "Demo", slug: "demo" };
  const input = { font_family_settings: settings };
  await wp.native.fontFamilies.create(input);
  await wp.native.fontFamilies.update(2, { font_family_settings: JSON.stringify(settings) });
  assert.equal(input.font_family_settings, settings);
  for (const call of calls) assert.equal(JSON.parse(call.body).font_family_settings, JSON.stringify(settings));
  const face = { fontFamily: "Demo", src: ["file:./demo.woff2"] };
  await wp.native.fontFaces(2).create({ font_face_settings: face });
  assert.equal(JSON.parse(calls[2].body).font_face_settings, JSON.stringify(face));
});
