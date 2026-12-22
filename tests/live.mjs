import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createWordPress, WordPressClient } from "@jellydai/wp-ts-sdk";

// 仅在显式指定的测试站运行。不要把凭据或站点响应写入日志。
const baseUrl = process.argv[2];
if (!baseUrl || process.argv[3] !== "--write" || !process.env.WP_USERNAME || !process.env.WP_APP_PASSWORD)
  throw new Error("Pass a test site URL and --write, and set WP_USERNAME and WP_APP_PASSWORD.");
const client = new WordPressClient({
  baseUrl,
  authentication: { username: process.env.WP_USERNAME, applicationPassword: process.env.WP_APP_PASSWORD },
  communication: { retryAttempts: 0 },
});
const wp = createWordPress(client);
const api = wp.native;
const marker = "sdk-" + randomUUID();
const current = (await api.users.get("me", { context: "edit", _fields: "id" })).data.id;
assert.ok(current > 0);
const failures = [];
/** 每组只清理本次创建成功的记录。逆序删除，确保子对象先于父对象释放。 */
async function run(name, check) {
  const cleanup = [];
  /** 创建后立即登记删除操作，避免后续断言失败时留下测试数据。 */
  async function create(resource, fields, query = { force: true }) {
    const { data } = await resource.create(fields);
    assert.ok(data.id);
    cleanup.unshift(() => resource.delete(data.id, query));
    return data.id;
  }
  try {
    await check(create, cleanup);
    console.log("PASS", name);
  } catch (e) {
    failures.push(name);
    console.error("FAIL", name, e.wordpressCode ?? e.code, e.message.slice(0, 140));
  } finally {
    for (const remove of cleanup)
      try {
        await remove();
      } catch (e) {
        failures.push(name + " cleanup");
        console.error("Cleanup failed", name, e.wordpressCode ?? e.code);
      }
  }
}
console.log("Test marker", marker);
await run("editor", async () => {
  for (const method of ["GET", "POST"]) {
    const { data } = await api.renderBlock("core/latest-posts", { attributes: { postsToShow: 1 } }, method);
    assert.equal(typeof data.rendered, "string");
  }
});
await run("comments", async (create) => {
  const post = await create(api.posts, { title: marker, status: "private", comment_status: "open" });
  const id = await create(api.comments, { post, content: marker, status: "hold" });
  assert.equal((await api.comments.get(id)).data.post, post);
  const { data } = await api.comments.update(id, { content: marker + " updated", status: "approved" });
  assert.equal(data.status, "approved");
  assert.ok((await api.comments.list({ post, context: "edit" })).data.some((c) => c.id === id));
});
for (const key of ["posts", "pages", "blocks", "navigation"]) {
  await run(key, async (create) => {
    const resource = api[key];
    const id = await create(resource, {
      title: marker,
      content: "<!-- wp:paragraph --><p>Test</p><!-- /wp:paragraph -->",
      status: "draft",
    });
    await resource.update(id, { title: marker + " edited" });
    assert.equal((await resource.get(id, { context: "edit" })).data.title.raw, marker + " edited");
    const versions = resource.revisions(id);
    const { data } = await versions.list();
    assert.ok(Array.isArray(data));
    if (data.length) assert.equal((await versions.get(data[0].id)).data.parent, id);
    const saves = resource.autosaves(id);
    const saved = (await saves.create({ title: marker + " autosave" })).data;
    assert.ok(saved.id);
    assert.ok(Array.isArray((await saves.list()).data));
  });
}
for (const key of ["templates", "templateParts"]) {
  await run(key, async (create) => {
    const resource = api[key];
    const id = await create(resource, {
      slug: marker,
      title: marker,
      content: "<!-- wp:paragraph --><p>Test</p><!-- /wp:paragraph -->",
    });
    assert.ok(id.endsWith("//" + marker));
    await resource.update(id, { title: marker + " updated" });
    assert.equal((await resource.get(id, { context: "edit" })).data.id, id);
    assert.ok(Array.isArray((await resource.revisions(id).list()).data));
    assert.ok(Array.isArray((await resource.autosaves(id).list()).data));
  });
}
for (const key of ["categories", "tags", "patternCategories"]) {
  await run(key, async (create) => {
    const resource = api[key];
    const id = await create(resource, { name: marker });
    await resource.update(id, { description: "sdk test" });
    assert.equal((await resource.get(id)).data.description, "sdk test");
  });
}
await run("menu items", async (create) => {
  const menus = await create(api.menus, { name: marker });
  const id = await create(api.menuItems, {
    menus,
    type: "custom",
    title: marker,
    url: baseUrl + "/",
    status: "publish",
  });
  await wp.updateMenuItem(id, { title: marker + " updated" });
  assert.equal((await api.menuItems.get(id, { context: "edit" })).data.menus, menus);
  const saves = api.menuItems.autosaves(id);
  const { data } = await saves.create({ title: marker + " unsaved" });
  assert.ok(data.id);
  assert.ok(Array.isArray((await saves.list()).data));
});
await run("font families", async (create) => {
  const settings = { name: marker, fontFamily: marker, slug: marker };
  const id = await create(api.fontFamilies, { font_family_settings: settings });
  assert.equal((await api.fontFamilies.get(id)).data.font_family_settings.slug, marker);
  assert.ok(Array.isArray((await api.fontFaces(id).list()).data));
});
await run("widgets", async (create) => {
  const id = await create(api.widgets, {
    id_base: "text",
    sidebar: "wp_inactive_widgets",
    instance: { raw: { title: marker, text: "Test" } },
  });
  await api.widgets.update(id, { instance: { raw: { title: marker, text: "Updated" } } });
  assert.equal((await api.widgets.get(id)).data.id, id);
});
await run("media", async (_, cleanup) => {
  // 一像素的 PNG 只用于验证表单、文件名和元数据往返。
  const file = new Blob(
    [
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
        "base64",
      ),
    ],
    { type: "image/png" },
  );
  const routes = Object.keys((await api.discovery.index()).data.routes);
  const processing = ["sideload", "finalize"].every((action) =>
    routes.some((path) => path.startsWith("/wp/v2/media/") && path.endsWith("/" + action)),
  );
  const { id } = await wp.uploadMedia(file, marker + ".png", {
    slug: marker,
    altText: "sdk",
    ...(processing ? { generateSubSizes: false } : {}),
  });
  cleanup.unshift(() => api.media.delete(id, { force: true }));
  await wp.updateMedia(id, { slug: marker + "-updated", altText: "updated" });
  const media = await wp.getMedia(id);
  assert.equal(media.slug, marker + "-updated");
  assert.equal(media.altText, "updated");
  const edited = await wp.editMedia(id, media.sourceUrl, [{ type: "rotate", args: { angle: 90 } }]);
  cleanup.unshift(() => api.media.delete(edited.id, { force: true }));
  assert.notEqual(edited.id, id);
  if (processing) {
    const form = new FormData();
    form.set("file", file, marker + "-thumbnail.png");
    form.set("image_size", "thumbnail");
    const { data } = await api.media.sideload(id, form);
    const result = await api.media.finalize(id, [data]);
    assert.equal(result.data.media_details.sizes.thumbnail.file, data.file);
  } else console.log("SKIP sideload/finalize (not registered)");
});
await run("users and application passwords", async (create, cleanup) => {
  const id = await create(
    api.users,
    { username: marker, email: marker + "@example.invalid", password: randomUUID(), roles: ["subscriber"] },
    { force: true, reassign: current },
  );
  await api.users.update(id, { name: "SDK Test" });
  assert.equal((await api.users.get(id)).data.name, "SDK Test");
  const passwords = api.applicationPasswords(id);
  const created = (await passwords.create(marker)).data;
  assert.ok(created.uuid);
  cleanup.unshift(() => passwords.delete(created.uuid));
  assert.ok(created.password);
  await passwords.update(created.uuid, marker + " edited");
  const info = (await passwords.get(created.uuid)).data;
  assert.equal(info.name, marker + " edited");
  assert.ok(!Object.hasOwn(info, "password"));
});
await run("native pagination", async (create) => {
  const first = await create(api.posts, { title: marker + " A", status: "draft" });
  const second = await create(api.posts, { title: marker + " B", status: "draft" });
  const query = {
    include: [first, second],
    status: "draft",
    orderby: "include",
    per_page: 1,
    context: "edit",
    _fields: ["id", "title"],
  };
  const rows = await api.posts.all(query);
  assert.deepEqual(
    rows.map((post) => post.id),
    [first, second],
  );
  assert.equal(rows[1].title.raw, marker + " B");
  assert.equal(Object.hasOwn(rows[0], "content"), false);
  assert.deepEqual(
    (await api.posts.all({ ...query, offset: 1 })).map((post) => post.id),
    [second],
  );
});
await run("batch", async (create) => {
  const id = await create(api.posts, { title: marker, status: "draft" });
  const result = await client.batch([
    { id: "update", request: { method: "POST", path: "wp/v2/posts/" + id, body: { title: marker + " batch" } } },
  ]);
  assert.equal(result.succeeded, 1);
  assert.equal((await wp.getPost(id)).id, id);
});
if (failures.length) throw new Error("Failed checks: " + failures.join(", "));
