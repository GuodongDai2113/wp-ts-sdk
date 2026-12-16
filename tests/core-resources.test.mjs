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

test("Classic menus, locations and items use their own collections and deletion rules", async () => {
  const menu = { id: 2, name: "Main navigation", locations: ["primary"] };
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
  await wp.createMenu({ name: menu.name, locations: ["primary"], autoAdd: false });
  assert.equal(calls.shift().path, "menu-locations");
  assert.equal(calls[0].body.auto_add, false);
  assert.equal((await Array.fromAsync(wp.iterateMenus()))[0].id, 2);
  assert.equal(calls[1].query.get("hide_empty"), "false");
  await wp.getMenu(2, "edit");
  await wp.updateMenu(2, { locations: [] });
  assert.deepEqual(calls.at(-1).body, { locations: [] });
  assert.equal((await wp.getMenuLocations()).primary.menu, 2);
  await wp.getMenuLocation("primary");
  assert.equal(calls.at(-1).path, "menu-locations/primary");
  await wp.createMenuItem({ menus: 2, type: "post_type", object: "page", objectId: 5 });
  assert.deepEqual(calls.at(-1).body, { menus: 2, type: "post_type", object: "page", object_id: 5 });
  const items = await Array.fromAsync(wp.iterateMenuItems({ menus: 2 }));
  assert.equal(items[0].id, 9);
  assert.equal(calls.at(-1).query.get("menus"), "2");
  await wp.getMenuItem(9);
  await wp.updateMenuItem(9, { parent: 0, menuOrder: 3 });
  assert.deepEqual(calls.at(-1).body, { parent: 0, menu_order: 3 });
  await wp.deleteMenuItem(9, true);
  await wp.deleteMenu(2, true);
  assert.deepEqual(
    calls.slice(-2).map((c) => [c.method, c.path, c.query.get("force")]),
    [
      ["DELETE", "menu-items/9", "true"],
      ["DELETE", "menus/2", "true"],
    ],
  );
  await assert.rejects(wp.deleteMenu(2), /confirmation/);
  assert.throws(() => wp.createMenuItem({ menus: 2, title: "Missing URL" }), /URL/);
  assert.throws(() => wp.updateMenuItem(9, { parent: 9 }), /parent/);
  assert.equal(calls.length, 12);
});

test("Pages validate hierarchy and templates while post queries preserve raw text, offsets and sticky filters", async () => {
  const row = { id: 8, title: { raw: "Original", rendered: "Rendered" }, template: "full.php", featured_media: 0 };
  const { wp, calls } = fixture([row], row, row, row, { ...row, status: "trash" }, [row], { ...row, sticky: false }, [
    row,
  ]);
  const page = (await wp.getPages({ context: "edit", menuOrder: 0, parent: 0, orderBy: "menuOrder" })).items[0];
  assert.equal(page.type, "page");
  assert.equal(page.title, "Original");
  assert.equal(page.template, "full.php");
  assert.equal(page.featuredMedia, 0);
  assert.equal(calls[0].path, "pages");
  assert.equal(calls[0].query.get("orderby"), "menu_order");
  for (const key of ["menu_order", "parent"]) assert.equal(calls[0].query.get(key), "0");
  assert.equal(calls[0].query.get("context"), "edit");
  await wp.getPage(8);
  await wp.createPage({ title: "Original", template: "full.php", parent: 0 });
  assert.deepEqual(calls.at(-1).body, { title: "Original", template: "full.php", parent: 0 });
  await wp.updatePage(8, { template: "" });
  assert.equal(calls.at(-1).path, "pages/8");
  assert.equal((await wp.deletePage(8)).status, "trash");
  assert.equal(calls.at(-1).query.get("force"), "false");
  const after = "2026-01-01T00:00:00Z";
  await wp.getPosts({ context: "edit", sticky: false, ignoreSticky: true, modifiedAfter: after, offset: 2 });
  const query = calls.at(-1).query;
  assert.equal(query.get("ignore_sticky"), "true");
  assert.equal(query.get("sticky"), "false");
  assert.equal(query.get("modified_after"), after);
  assert.equal(query.get("offset"), "2");
  assert.equal((await wp.updatePost(8, { sticky: false, format: "aside" })).sticky, false);
  assert.deepEqual(calls.at(-1).body, { sticky: false, format: "aside" });
  assert.equal((await Array.fromAsync(wp.iteratePages({ offset: 0 }))).length, 1);
  await assert.rejects(wp.getPages({ sticky: true }), /Sticky/);
  await assert.rejects(wp.getPosts({ page: 1, offset: 0 }), /offset/);
  await assert.rejects(wp.updatePost(8, { sticky: true, password: "test" }), /password/);
  await assert.rejects(wp.updatePage(8, { parent: 8 }), /cycle/);
  assert.equal(calls.length, 8);
});

test("Site settings submit valid partial changes and remote queries preserve the local registry", async () => {
  const genre = { slug: "genre", types: ["book"], restBase: "genres" };
  const { wp, calls } = fixture(
    { title: "Site", custom: 42 },
    { useSmilies: false },
    { genre },
    genre,
    [],
    { slug: "page" },
    { draft: { slug: "draft" } },
    { slug: "draft" },
    [{ id: 3 }],
  );
  assert.equal((await wp.getSiteSettings()).custom, 42);
  const patch = { pageOnFront: 0, useSmilies: false, description: "" };
  await wp.updateSiteSettings(patch);
  assert.deepEqual(calls.at(-1).body, { page_on_front: 0, use_smilies: false, description: "" });
  assert.equal(calls.at(-1).path, "settings");
  assert.throws(() => wp.updateSiteSettings({ title: null }), /title/);
  assert.throws(() => wp.updateSiteSettings({ unknown: 2 }), /unknown/);
  await assert.rejects(wp.updateSiteSettings({}), /Empty/);
  assert.deepEqual((await wp.getRemoteTaxonomies("book", "edit")).genre, genre);
  assert.equal(calls.at(-1).query.get("type"), "book");
  assert.equal(calls.at(-1).query.get("context"), "edit");
  await wp.getRemoteTaxonomy("genre");
  assert.equal(wp.taxonomyExists("genre"), false);
  assert.deepEqual(await wp.getRemotePostTypes(), {});
  await wp.getRemotePostType("page");
  await wp.getPostStatuses();
  await wp.getPostStatus("draft");
  await wp.getTerms({ context: "edit" });
  assert.equal(calls.at(-1).query.get("context"), "edit");
  assert.deepEqual(
    calls.slice(2).map((c) => c.path),
    ["taxonomies", "taxonomies/genre", "types", "types/page", "statuses", "statuses/draft", "categories"],
  );
});

test("Plugins support unpaginated lists, inactive installs and separate activation and removal while themes are read-only", async () => {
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
  assert.deepEqual(await wp.getPlugins({ status: ["inactive", "active"] }), [plugin]);
  assert.deepEqual(calls[0].query.getAll("status[]"), ["inactive", "active"]);
  await wp.getPlugin(plugin.plugin);
  assert.equal(calls.at(-1).path, "plugins/example/main");
  await wp.installPlugin("example");
  assert.deepEqual(calls.at(-1).body, { slug: "example", status: "inactive" });
  await wp.updatePluginStatus(plugin.plugin, "network-active");
  assert.deepEqual(calls.at(-1).body, { status: "network-active" });
  await wp.deletePlugin(plugin.plugin, true);
  assert.equal(calls.at(-1).method, "DELETE");
  assert.equal(calls.at(-1).query.size, 0);
  await wp.getThemes();
  await wp.getTheme(theme.stylesheet);
  assert.equal(calls.at(-1).path, "themes/parent/child");
  assert.deepEqual(await wp.getActiveTheme(), theme);
  assert.equal(calls.at(-1).query.get("status[]"), "active");
  assert.ok(calls.slice(-3).every((c) => c.method === "GET"));
  for (const key of ["../bad", "a/b/c", "example/main.php", "a%2fb", "a?x"]) assert.throws(() => wp.getPlugin(key));
  await assert.rejects(wp.deletePlugin(plugin.plugin, false), /confirmation/);
  assert.throws(() => wp.getThemes("network-active"));
  assert.equal(calls.length, 8);
});

test("Media filters accept multiple MIME groups, edits create new IDs and post-processing preserves IDs", async () => {
  const { wp, calls } = fixture([{ id: 4, mime_type: "image/png" }], { id: 5 }, { id: 4 });
  await wp.getMediaItems({ mediaType: ["image", "video"], status: "inherit", include: [4], context: "edit" });
  assert.deepEqual(calls[0].query.getAll("media_type[]"), ["image", "video"]);
  const src = "https://example.invalid/photo.jpg";
  const modifiers = [
    { type: "rotate", args: { angle: 90 } },
    { type: "flip", args: { flip: { horizontal: true, vertical: false } } },
    { type: "crop", args: { left: 5, top: 10, width: 90, height: 80 } },
  ];
  assert.equal((await wp.editMedia(4, src, modifiers)).id, 5);
  assert.equal(calls[1].path, "media/4/edit");
  assert.deepEqual(calls[1].body, { src, modifiers });
  await wp.createMediaSubsizes(4);
  assert.equal(calls[2].path, "media/4/post-process");
  assert.deepEqual(calls[2].body, { action: "create-image-subsizes" });
  await assert.rejects(wp.editMedia(4, src, [{ type: "crop", args: { left: 10, top: 0, width: 95, height: 10 } }]));
  assert.equal(calls.length, 3);
});

test("Taxonomy queries support hierarchy, all-term matching, unions and custom exclusions", async () => {
  const { wp, calls } = fixture([], []);
  wp.registerTaxonomy("region", "post", { restBase: "regions", showInRest: true });
  await wp.getPosts({
    taxQuery: {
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
  await wp.getPosts({ categoriesExclude: [2], tagsExclude: [3, 4] });
  assert.equal(calls[1].query.get("categories_exclude"), "2");
  assert.equal(calls[1].query.get("tags_exclude"), "3,4");
  await assert.rejects(wp.getPosts({ tags: [1], taxQuery: [{ taxonomy: "post_tag", terms: [2] }] }), /Duplicate/);
  assert.equal(calls.length, 2);
});

test("Invalid menu locations prevent writes and clearing or deleting a location validates the response", async () => {
  const { wp, calls } = fixture(
    [],
    { id: 2, locations: ["sidebar"] },
    { deleted: true, previous: { id: 9 } },
    { id: 7 },
  );
  await assert.rejects(wp.createMenu({ name: "Test", locations: ["footer", "footer"] }), /Duplicate/);
  await assert.rejects(wp.createMenu({ name: "Test", locations: ["missing"] }), /Unknown menu location/);
  assert.deepEqual(
    calls.map((x) => x.method),
    ["GET"],
  );
  await assert.rejects(wp.updateMenu(2, { locations: [] }), /Unexpected menu locations/);
  await assert.rejects(wp.deleteMenuItem(8, true), /not confirmed/);
  await assert.rejects(wp.getMenu(2), /Unexpected menu resource/);
  assert.throws(() => wp.updateMenu(undefined, { name: "Test" }), /Menu id/);
  assert.throws(() => wp.updateMenuItem(undefined, { title: "Test" }), /Menu item id/);
  assert.equal(calls.length, 4);
});

test("Menu parent checks reject cross-menu links, indirect cycles and orphaned children before writing", async () => {
  const root = { id: 1, menus: 7, parent: 0 };
  const child = { id: 2, menus: 7, parent: 1 };
  const grandchild = { id: 3, menus: 7, parent: 2 };
  const { wp, calls } = fixture(root, grandchild, child, child, { id: 4, menus: 8, parent: 0 }, root, [root, child]);
  await assert.rejects(wp.updateMenuItem(1, { parent: 3 }), /cycle/);
  await assert.rejects(wp.updateMenuItem(2, { parent: 4 }), /another menu/);
  await assert.rejects(wp.updateMenuItem(1, { menus: 8, parent: 0 }), /child menu items/);
  assert.equal(calls.length, 7);
  assert.ok(calls.every((c) => c.method === "GET"));
});

test("Menu item sorting snapshots filters and rejects results from other menus", async () => {
  const { wp, calls } = fixture([{ id: 4, menus: 7 }], [{ id: 5, menus: 8 }]);
  const include = [4, 5];
  const items = wp.iterateMenuItems({ include, orderBy: "include", menus: 7, order: "desc" });
  include.push(6);
  assert.equal((await items.next()).value.id, 4);
  assert.deepEqual(calls[0].query.getAll("include[]"), ["4", "5"]);
  assert.equal(calls[0].query.get("order"), "desc");
  await assert.rejects(wp.getMenuItems({ menus: 7 }), /assignment/);
  await assert.rejects(wp.getMenuItems({ include: [3, 3] }), /duplicate/);
  await assert.rejects(wp.getMenuItems({ orderBy: "include" }), /requires/);
  assert.equal(calls.length, 2);
});

test("Media iteration uses fixed offset windows and rejects original image replacement and mixed upload options", async () => {
  const headers = { "X-WP-Total": "5", "X-WP-TotalPages": "3" };
  const { wp, calls } = fixture(Response.json([], { headers }), Response.json([{ id: 6 }], { headers }), { id: 6 });
  assert.deepEqual(await Array.fromAsync(wp.iterateMedia({ offset: 1, perPage: 2 })), [{ id: 6 }]);
  assert.deepEqual(
    calls.map((c) => c.query.get("offset")),
    ["1", "3"],
  );
  assert.ok(calls.every((c) => !c.query.has("page")));
  await assert.rejects(wp.getMediaItems({ offset: 0, page: 2 }), /page or offset/);
  await assert.rejects(
    wp.editMedia(6, "https://example.invalid/test.png", [{ type: "rotate", args: { angle: 90 } }]),
    /new attachment/,
  );
  await assert.rejects(wp.updateMedia(6, { convertFormat: false }), /Invalid media field/);
  await assert.rejects(wp.uploadMedia(new Blob(["a"]), "a.png", { generateSubSizes: "false" }), /Invalid upload/);
  assert.equal(calls.length, 3);
});
