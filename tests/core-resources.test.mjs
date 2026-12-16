import assert from "node:assert/strict";
import { test } from "node:test";
import { WordPressClient, createWordPress } from "@jellydai/wp-ts-sdk";

/** 每个测试独立收集序列化后的请求，任何未声明的网络操作均被拒绝。 */
function fixture(...responses) {
  const calls = [];
  const wp = createWordPress(
    new WordPressClient({
      /** 测试站点采用子目录安装。 */
      baseUrl: "https://example.invalid/blog",
      /** 在本地检查请求，不连接真实站点。 */
      async fetchImplementation(url, init) {
        const { pathname, searchParams } = new URL(url);
        calls.push({
          path: pathname.replace(/^\/blog\/wp-json\/wp\/v2\//, ""),
          method: init.method,
          query: searchParams,
          body: init.body ? JSON.parse(init.body) : undefined,
        });
        assert.ok(responses.length, "Unexpected request");
        const data = responses.shift();
        if (data instanceof Response) return data;
        return Response.json(data, { headers: { "X-WP-Total": "1", "X-WP-TotalPages": "1" } });
      },
    }),
  );
  return { wp, calls };
}

test("经典菜单、位置和菜单项分别使用正确的集合及永久删除协议", async () => {
  const menu = { id: 2, name: "首页导航", locations: ["primary"] };
  const entry = { id: 9, menus: 2, parent: 0 };
  const location = { name: "primary", menu: 2 };
  const { wp, calls } = fixture(
    { primary: location },
    menu,
    [menu],
    menu,
    { ...menu, locations: [] },
    { primary: location },
    location,
    entry,
    [entry],
    entry,
    entry,
    { deleted: true, previous: entry },
    { deleted: true, previous: menu },
  );
  await wp.create_menu({ name: menu.name, locations: ["primary"], auto_add: false });
  assert.equal(calls.shift().path, "menu-locations");
  assert.equal(calls[0].body.auto_add, false);
  assert.equal((await Array.fromAsync(wp.iterate_menus()))[0].id, 2);
  assert.equal(calls[1].query.get("hide_empty"), "false");
  await wp.get_menu(2, "edit");
  await wp.update_menu(2, { locations: [] });
  assert.deepEqual(calls.at(-1).body, { locations: [] });
  assert.equal((await wp.get_menu_locations()).primary.menu, 2);
  await wp.get_menu_location("primary");
  assert.equal(calls.at(-1).path, "menu-locations/primary");
  await wp.create_menu_item({ menus: 2, type: "post_type", object: "page", object_id: 5 });
  assert.equal(calls.at(-1).body.menus, 2);
  const items = await Array.fromAsync(wp.iterate_menu_items({ menus: 2 }));
  assert.equal(items[0].id, 9);
  assert.equal(calls.at(-1).query.get("menus"), "2");
  await wp.get_menu_item(9);
  await wp.update_menu_item(9, { parent: 0, menu_order: 3 });
  assert.deepEqual(calls.at(-1).body, { parent: 0, menu_order: 3 });
  await wp.delete_menu_item(9, true);
  await wp.delete_menu(2, true);
  assert.deepEqual(
    calls.slice(-2).map((c) => [c.method, c.path, c.query.get("force")]),
    [
      ["DELETE", "menu-items/9", "true"],
      ["DELETE", "menus/2", "true"],
    ],
  );
  await assert.rejects(wp.delete_menu(2), /confirmation/);
  assert.throws(() => wp.create_menu_item({ menus: 2, title: "缺少网址" }), /URL/);
  assert.throws(() => wp.update_menu_item(9, { parent: 9 }), /parent/);
  assert.equal(calls.length, 12);
});

test("页面复用层级与模板校验，文章查询保留编辑原文、偏移和置顶条件", async () => {
  const row = { id: 8, title: { raw: "原文", rendered: "显示" }, template: "full.php", featured_media: 0 };
  const { wp, calls } = fixture([row], row, row, row, row, [row], { ...row, sticky: false }, [row]);
  const page = (await wp.get_pages({ context: "edit", menu_order: 0, post_parent: 0, orderby: "menu_order" })).items[0];
  assert.equal(page.post_type, "page");
  assert.equal(page.post_title, "原文");
  assert.equal(page.template, "full.php");
  assert.equal(page.featured_media, 0);
  assert.equal(calls[0].path, "pages");
  for (const key of ["menu_order", "parent"]) assert.equal(calls[0].query.get(key), "0");
  assert.equal(calls[0].query.get("context"), "edit");
  await wp.get_page(8);
  await wp.create_page({ post_title: "原文", template: "full.php", post_parent: 0 });
  assert.deepEqual(calls.at(-1).body, { title: "原文", template: "full.php", parent: 0 });
  await wp.update_page(8, { template: "" });
  assert.equal(calls.at(-1).path, "pages/8");
  await wp.delete_page(8);
  assert.equal(calls.at(-1).query.get("force"), "false");
  const after = "2026-01-01T00:00:00Z";
  await wp.get_posts({ context: "edit", sticky: false, ignore_sticky_posts: 1, modified_after: after, offset: 2 });
  const query = calls.at(-1).query;
  assert.equal(query.get("ignore_sticky"), "true");
  assert.equal(query.get("sticky"), "false");
  assert.equal(query.get("modified_after"), after);
  assert.equal(query.get("offset"), "2");
  assert.equal((await wp.wp_update_post({ ID: 8, sticky: false, format: "aside" })).sticky, false);
  assert.deepEqual(calls.at(-1).body, { sticky: false, format: "aside" });
  assert.equal((await Array.fromAsync(wp.iterate_pages({ offset: 0 }))).length, 1);
  await assert.rejects(wp.get_pages({ sticky: true }), /Sticky/);
  await assert.rejects(wp.get_posts({ paged: 1, offset: 0 }), /offset/);
  await assert.rejects(wp.wp_update_post({ ID: 8, sticky: true, post_password: "test" }), /password/);
  await assert.rejects(wp.update_page(8, { post_parent: 8 }), /cycle/);
  assert.equal(calls.length, 8);
});

test("站点设置只提交有效的局部修改，远程资源查询不会覆盖本地注册表", async () => {
  const genre = { slug: "genre", types: ["book"], rest_base: "genres" };
  const { wp, calls } = fixture(
    { title: "站点", custom: 42 },
    { use_smilies: false },
    { genre },
    genre,
    [],
    { slug: "page" },
    { draft: { slug: "draft" } },
    { slug: "draft" },
    [{ id: 3 }],
  );
  assert.equal((await wp.get_site_settings()).custom, 42);
  const patch = { page_on_front: 0, use_smilies: false, description: "" };
  await wp.update_site_settings(patch);
  assert.deepEqual(calls.at(-1).body, patch);
  assert.equal(calls.at(-1).path, "settings");
  assert.throws(() => wp.update_site_settings({ title: null }), /title/);
  assert.throws(() => wp.update_site_settings({ unknown: 2 }), /unknown/);
  await assert.rejects(wp.update_site_settings({}), /Empty/);
  assert.deepEqual((await wp.get_remote_taxonomies("book", "edit")).genre, genre);
  assert.equal(calls.at(-1).query.get("type"), "book");
  assert.equal(calls.at(-1).query.get("context"), "edit");
  await wp.get_remote_taxonomy("genre");
  assert.equal(wp.taxonomy_exists("genre"), false);
  assert.deepEqual(await wp.get_remote_post_types(), {});
  await wp.get_remote_post_type("page");
  await wp.get_post_statuses();
  await wp.get_post_status("draft");
  await wp.get_terms({ context: "edit" });
  assert.equal(calls.at(-1).query.get("context"), "edit");
  assert.deepEqual(
    calls.slice(2).map((c) => c.path),
    ["taxonomies", "taxonomies/genre", "types", "types/page", "statuses", "statuses/draft", "categories"],
  );
});

test("插件无分页头，安装默认停用，启停与删除独立，主题只读", async () => {
  const plugin = { plugin: "example/main", status: "inactive" };
  const theme = { stylesheet: "parent/child", status: "active" };
  const { wp, calls } = fixture(
    Response.json([plugin]),
    plugin,
    plugin,
    plugin,
    { deleted: true, previous: plugin },
    [theme],
    theme,
    [theme],
  );
  assert.deepEqual(await wp.get_plugins({ status: ["inactive", "active"] }), [plugin]);
  assert.deepEqual(calls[0].query.getAll("status[]"), ["inactive", "active"]);
  await wp.get_plugin(plugin.plugin);
  assert.equal(calls.at(-1).path, "plugins/example/main");
  await wp.install_plugin("example");
  assert.deepEqual(calls.at(-1).body, { slug: "example", status: "inactive" });
  await wp.update_plugin_status(plugin.plugin, "network-active");
  assert.deepEqual(calls.at(-1).body, { status: "network-active" });
  await wp.delete_plugin(plugin.plugin, true);
  assert.equal(calls.at(-1).method, "DELETE");
  assert.equal(calls.at(-1).query.size, 0);
  await wp.get_themes();
  await wp.get_theme(theme.stylesheet);
  assert.equal(calls.at(-1).path, "themes/parent/child");
  assert.deepEqual(await wp.get_active_theme(), theme);
  assert.equal(calls.at(-1).query.get("status[]"), "active");
  assert.ok(calls.slice(-3).every((c) => c.method === "GET"));
  for (const key of ["../bad", "a/b/c", "example/main.php", "a%2fb", "a?x"]) assert.throws(() => wp.get_plugin(key));
  await assert.rejects(wp.delete_plugin(plugin.plugin, false), /confirmation/);
  assert.throws(() => wp.get_themes("network-active"));
  assert.equal(calls.length, 8);
});

test("媒体按多个 MIME 类别筛选，编辑产生新编号，后处理保留原编号", async () => {
  const { wp, calls } = fixture([{ id: 4, mime_type: "image/png" }], { id: 5 }, { id: 4 });
  await wp.get_media_items({ media_type: ["image", "video"], status: "inherit", include: [4], context: "edit" });
  assert.deepEqual(calls[0].query.getAll("media_type[]"), ["image", "video"]);
  const src = "https://example.invalid/photo.jpg";
  const modifiers = [
    { type: "rotate", args: { angle: 90 } },
    { type: "flip", args: { flip: { horizontal: true, vertical: false } } },
    { type: "crop", args: { left: 5, top: 10, width: 90, height: 80 } },
  ];
  assert.equal((await wp.edit_media(4, src, modifiers)).id, 5);
  assert.equal(calls[1].path, "media/4/edit");
  assert.deepEqual(calls[1].body, { src, modifiers });
  await wp.create_media_subsizes(4);
  assert.equal(calls[2].path, "media/4/post-process");
  assert.deepEqual(calls[2].body, { action: "create-image-subsizes" });
  await assert.rejects(wp.edit_media(4, src, [{ type: "crop", args: { left: 10, top: 0, width: 95, height: 10 } }]));
  assert.equal(calls.length, 3);
});

test("分类查询支持层级、组内全部匹配、分类间并集与自定义分类排除", async () => {
  const { wp, calls } = fixture([], []);
  wp.register_taxonomy("region", "post", { rest_base: "regions", show_in_rest: true });
  await wp.get_posts({
    tax_query: {
      relation: "OR",
      clauses: [
        { taxonomy: "category", terms: [2, 3], operator: "AND" },
        { taxonomy: "region", terms: [4], operator: "NOT IN" },
      ],
    },
  });
  const { query } = calls[0];
  assert.equal(query.get("tax_relation"), "OR");
  assert.equal(query.get("categories[terms]"), "2,3");
  assert.equal(query.get("categories[operator]"), "AND");
  assert.equal(query.get("categories[include_children]"), "true");
  assert.equal(query.get("regions_exclude"), "4");
  await wp.get_posts({ category__not_in: [2], tag__not_in: [3, 4] });
  assert.equal(calls[1].query.get("categories_exclude"), "2");
  assert.equal(calls[1].query.get("tags_exclude"), "3,4");
  await assert.rejects(wp.get_posts({ tag__in: [1], tax_query: [{ taxonomy: "post_tag", terms: [2] }] }), /Duplicate/);
  assert.equal(calls.length, 2);
});

test("菜单位置无效时不提交写入，位置清空和删除校验返回对象", async () => {
  const { wp, calls } = fixture(
    [],
    { id: 2, locations: ["sidebar"] },
    { deleted: true, previous: { id: 9 } },
    { id: 7 },
  );
  await assert.rejects(wp.create_menu({ name: "测试", locations: ["footer", "footer"] }), /Duplicate/);
  await assert.rejects(wp.create_menu({ name: "测试", locations: ["missing"] }), /Unknown menu location/);
  assert.deepEqual(
    calls.map((x) => x.method),
    ["GET"],
  );
  await assert.rejects(wp.update_menu(2, { locations: [] }), /Unexpected menu locations/);
  await assert.rejects(wp.delete_menu_item(8, true), /not confirmed/);
  await assert.rejects(wp.get_menu(2), /Unexpected menu resource/);
  assert.throws(() => wp.update_menu(undefined, { name: "测试" }), /Menu id/);
  assert.throws(() => wp.update_menu_item(undefined, { title: "测试" }), /Menu item id/);
  assert.equal(calls.length, 4);
});

test("菜单父链阻止跨菜单、间接循环和遗留子项，失败前只发出读取", async () => {
  const root = { id: 1, menus: 7, parent: 0 };
  const child = { id: 2, menus: 7, parent: 1 };
  const grandchild = { id: 3, menus: 7, parent: 2 };
  const { wp, calls } = fixture(root, grandchild, child, child, { id: 4, menus: 8, parent: 0 }, root, [root, child]);
  await assert.rejects(wp.update_menu_item(1, { parent: 3 }), /cycle/);
  await assert.rejects(wp.update_menu_item(2, { parent: 4 }), /another menu/);
  await assert.rejects(wp.update_menu_item(1, { menus: 8, parent: 0 }), /child menu items/);
  assert.equal(calls.length, 7);
  assert.ok(calls.every((c) => c.method === "GET"));
});

test("按编号排序菜单项时冻结筛选条件，拒绝未按菜单筛选的响应", async () => {
  const { wp, calls } = fixture([{ id: 4, menus: 7 }], [{ id: 5, menus: 8 }]);
  const include = [4, 5];
  const items = wp.iterate_menu_items({ include, orderby: "include", menus: 7, order: "desc" });
  include.push(6);
  assert.equal((await items.next()).value.id, 4);
  assert.deepEqual(calls[0].query.getAll("include[]"), ["4", "5"]);
  assert.equal(calls[0].query.get("order"), "desc");
  await assert.rejects(wp.get_menu_items({ menus: 7 }), /assignment/);
  await assert.rejects(wp.get_menu_items({ include: [3, 3] }), /duplicate/);
  await assert.rejects(wp.get_menu_items({ orderby: "include" }), /requires/);
  assert.equal(calls.length, 2);
});

test("媒体偏移按固定窗口遍历，禁止覆盖原图和混用上传参数", async () => {
  const headers = { "X-WP-Total": "5", "X-WP-TotalPages": "3" };
  const { wp, calls } = fixture(Response.json([], { headers }), Response.json([{ id: 6 }], { headers }), { id: 6 });
  assert.deepEqual(await Array.fromAsync(wp.iterate_media({ offset: 1, per_page: 2 })), [{ id: 6 }]);
  assert.deepEqual(
    calls.map((c) => c.query.get("offset")),
    ["1", "3"],
  );
  assert.ok(calls.every((c) => !c.query.has("page")));
  await assert.rejects(wp.get_media_items({ offset: 0, page: 2 }), /page or offset/);
  await assert.rejects(
    wp.edit_media(6, "https://example.invalid/test.png", [{ type: "rotate", args: { angle: 90 } }]),
    /new attachment/,
  );
  await assert.rejects(wp.update_media(6, { convert_format: false }), /Invalid media field/);
  await assert.rejects(wp.upload_media(new Blob(["a"]), "a.png", { generate_sub_sizes: "false" }), /Invalid upload/);
  assert.equal(calls.length, 3);
});
