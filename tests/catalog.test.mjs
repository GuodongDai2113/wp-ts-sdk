import test from "node:test";
import assert from "node:assert/strict";
import { offline, page, baseUrl } from "./offline.mjs";

const media = { id: 3, mime_type: "image/png", source_url: baseUrl + "/file.png", media_details: { width: 12 } };

test("attachments expose metadata without additional requests and verify MIME filters", async () => {
  const { wp, calls } = offline([media, page([media]), page([media]), page([media])]);
  const attachment = await wp.getPost(3, "attachment");
  assert.equal(await wp.getAttachmentUrl(attachment), media.source_url);
  assert.deepEqual(await wp.getAttachmentMetadata(attachment), { width: 12 });
  assert.equal(calls.length, 1);
  const posts = await wp.getPosts({ type: "attachment", mimeType: ["image", "image/png"], status: "inherit" });
  assert.equal(posts.items[0].mimeType, "image/png");
  await assert.rejects(wp.getAttachments({ mediaType: "audio" }), /MIME/);
  for await (const file of wp.iterateMedia()) assert.equal(file.sourceUrl, media.source_url);
  assert.equal(calls.length, 4);
});

test("media upload preserves bytes and image edits require a new identity", async () => {
  const { wp, calls } = offline([media, { id: 5 }, media, media, { ...media, status: "trash" }]);
  const blob = new Blob(["abc"]);
  await assert.rejects(wp.uploadMedia(blob, "bad/name"), /filename/);
  await wp.uploadMedia(blob, "a.png", { altText: "A", post: 0, generateSubSizes: false });
  assert.equal(await calls[0].body.get("file").text(), "abc");
  assert.equal(calls[0].body.get("alt_text"), "A");
  const rotate = { type: "rotate", args: { angle: 90 } };
  const crop = { type: "crop", args: { left: 0, top: 0, width: 50, height: 50 } };
  assert.equal((await wp.editMedia(3, media.source_url, [rotate, crop])).id, 5);
  await assert.rejects(wp.editMedia(3, media.source_url, [rotate]), /new attachment/);
  await wp.createMediaSubsizes(3);
  assert.equal(JSON.parse(calls[3].body).action, "create-image-subsizes");
  assert.equal((await wp.deleteMedia(3)).status, "trash");
});

test("menu locations are checked before saving and item parents must share the menu", async () => {
  const locations = { header: { menu: 2 } };
  const menu = { id: 2, locations: ["header"] };
  const item = { id: 8, menus: 2, parent: 0 };
  const { wp, calls } = offline([
    locations,
    locations,
    menu,
    locations,
    page([menu]),
    page([item]),
    item,
    item,
    { ...item, id: 9, parent: 8 },
  ]);
  await assert.rejects(wp.createMenu({ name: "A", locations: ["other"] }), /Unknown/);
  await wp.createMenu({ name: "A", locations: ["header"] });
  assert.deepEqual(await wp.getNavMenuLocations(), { header: 2 });
  assert.equal((await wp.getMenus()).items[0].id, 2);
  assert.deepEqual((await wp.getNavMenuItems(2)).items, [item]);
  const link = { title: "Home", url: baseUrl, parent: 8 };
  await assert.rejects(wp.createMenuItem({ ...link, menus: 4 }), /another menu/);
  assert.equal((await wp.createMenuItem({ ...link, menus: 2 })).id, 9);
  assert.equal(calls.filter((c) => c.method === "POST").length, 2);
});

test("plugin operations encode paths and require a matching deletion receipt", async () => {
  const plugin = { plugin: "demo/main", status: "active" };
  const { wp, calls } = offline([
    [plugin],
    plugin,
    plugin,
    plugin,
    { deleted: true, previous: plugin },
    [{ status: "inactive" }, { status: "active" }],
  ]);
  assert.throws(() => wp.getPlugin("../demo"));
  assert.equal((await wp.getPlugins({ status: "active" })).length, 1);
  await wp.getPlugin(plugin.plugin);
  assert.ok(calls[1].url.pathname.endsWith("/plugins/demo/main"));
  await wp.installPlugin("demo");
  assert.equal(JSON.parse(calls[2].body).status, "inactive");
  await wp.updatePluginStatus(plugin.plugin, "active");
  await assert.rejects(wp.deletePlugin(plugin.plugin, false), /confirmation/);
  assert.deepEqual((await wp.deletePlugin(plugin.plugin, true)).previous, plugin);
  assert.equal((await wp.getActiveTheme()).status, "active");
});

test("settings validate before dispatch and remote definitions stay separate from the registry", async () => {
  const { wp, calls } = offline([
    { posts_per_page: 15 },
    { posts_per_page: 5 },
    { book: { slug: "book" } },
    [],
    { publish: { slug: "publish" } },
  ]);
  for (const patch of [
    { url: "ftp://example.invalid" },
    { email: "bad" },
    { startOfWeek: 7 },
    { postsPerPage: 0 },
    { showOnFront: "bad" },
    { other: 1 },
  ])
    assert.throws(() => wp.updateSiteSettings(patch), TypeError);
  assert.equal((await wp.getSiteSettings()).postsPerPage, 15);
  await wp.updateSiteSettings({ postsPerPage: 5 });
  assert.deepEqual(JSON.parse(calls[1].body), { posts_per_page: 5 });
  assert.equal((await wp.getRemotePostTypes()).book.slug, "book");
  assert.equal(wp.postTypeExists("book"), false);
  assert.deepEqual(await wp.getRemoteTaxonomies("book"), {});
  assert.equal((await wp.getPostStatuses()).publish.slug, "publish");
});

test("custom controller translates top-level fields and rejects ambiguous data", async () => {
  const book = { display_name: "A", meta: { display_name: "nested" } };
  const { wp, calls } = offline([page([book]), book, { ...book, displayName: "B" }, []]);
  const books = wp.rest.controller({
    namespace: "demo/v1",
    route: "books",
    methods: ["GET", "POST"],
    fields: { displayName: "display_name" },
    writable: ["displayName"],
    queryFields: { inStock: "in_stock" },
    orderFields: { displayName: "display_name" },
  });
  const { items } = await books.page({ orderBy: "displayName", inStock: true });
  assert.deepEqual(items, [{ displayName: "A", meta: book.meta }]);
  assert.equal(calls[0].url.searchParams.get("in_stock"), "true");
  await books.post({ displayName: "A" }, "7");
  assert.deepEqual(JSON.parse(calls[1].body), { display_name: "A" });
  await assert.rejects(books.get("7"));
  await assert.rejects(books.page(), /pagination/);
  await assert.rejects(books.post({ other: "B" }));
  assert.equal(calls.length, 4);
});
