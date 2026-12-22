import test from "node:test";
import assert from "node:assert/strict";
import { offline, page } from "./offline.mjs";

const user = {
  id: 8,
  name: "Editor",
  first_name: "Lin",
  last_name: "Wu",
  registered_date: "2026-02-01",
  avatar_urls: { 48: "avatar" },
  extra_capabilities: { custom_cap: true },
};
/** 模拟永久删除回执，保留删除前的快照以校验目标编号。 */
const receipt = (previous) => ({ deleted: true, previous });
/** 每次生成独立的拒绝响应，避免重复读取已消费的响应体。 */
const denied = () =>
  Response.json({ code: "rest_forbidden", message: "Denied", data: { status: 403 } }, { status: 403 });
/** 去掉测试站点的子目录和命名空间，只比较资源路径。 */
const route = (call) => call.url.pathname.split("/wp/v2/")[1];

test("users filter, translate and snapshot query parameters, then iterate pages", async () => {
  const { wp, calls } = offline([page([user], 4, 2), page([], 0, 0), page([user], 2, 2), page([{ id: 9 }], 2, 2)]);
  const args = {
    roles: ["editor"],
    capabilities: ["edit_posts"],
    slug: "editor",
    searchColumns: ["name"],
    hasPublishedPosts: ["post"],
    orderBy: "registeredDate",
    perPage: 2,
    who: "authors",
  };
  const pending = wp.queryUsers(args);
  args.roles.push("subscriber");
  const result = await pending;
  assert.deepEqual(result.params.roles, ["editor"]);
  assert.deepEqual(result.params.slug, ["editor"]);
  assert.deepEqual([result.userCount, result.foundUsers, result.maxNumPages], [1, 4, 2]);
  const row = result.users[0];
  assert.equal(row.firstName, "Lin");
  assert.equal(row.lastName, "Wu");
  assert.equal(row.registeredDate, user.registered_date);
  assert.equal(row.avatarUrls[48], "avatar");
  assert.equal(row.extraCapabilities.custom_cap, true);
  assert.equal("email" in row, false);
  assert.equal(route(calls[0]), "users");
  assert.deepEqual(Object.fromEntries(calls[0].url.searchParams), {
    "roles[]": "editor",
    "capabilities[]": "edit_posts",
    "slug[]": "editor",
    "search_columns[]": "name",
    "has_published_posts[]": "post",
    orderby: "registered_date",
    per_page: "2",
    who: "authors",
  });
  assert.deepEqual((await wp.getUsers()).items, []);
  assert.deepEqual(
    (await Array.fromAsync(wp.iterateUsers({ perPage: 1 }))).map((u) => u.id),
    [8, 9],
  );
  assert.equal(calls[3].url.searchParams.get("page"), "2");
});

test("users read and write the numeric and current routes without leaking passwords", async () => {
  const { wp, calls } = offline([
    user,
    user,
    { ...user, password: "hidden" },
    user,
    user,
    receipt(user),
    receipt(user),
    denied(),
  ]);
  await wp.getUser(8, "edit");
  await wp.getCurrentUser();
  const created = await wp.createUser({
    username: "editor",
    email: "e@example.org",
    password: "test-only",
    firstName: "Lin",
  });
  assert.equal("password" in created, false);
  await wp.updateUser(8, { lastName: "Wu", roles: ["editor"] });
  await wp.updateCurrentUser({ description: "" });
  assert.equal((await wp.deleteUser(8, { force: true, reassign: 4 })).previous.firstName, "Lin");
  await wp.deleteCurrentUser({ force: true, reassign: false });
  assert.deepEqual(calls.map(route), ["users/8", "users/me", "users", "users/8", "users/me", "users/8", "users/me"]);
  assert.deepEqual(
    calls.map((c) => c.method),
    ["GET", "GET", "POST", "POST", "POST", "DELETE", "DELETE"],
  );
  assert.equal(calls[0].url.searchParams.get("context"), "edit");
  assert.equal(JSON.parse(calls[2].body).first_name, "Lin");
  assert.deepEqual(JSON.parse(calls[3].body), { last_name: "Wu", roles: ["editor"] });
  assert.deepEqual(JSON.parse(calls[4].body), { description: "" });
  assert.deepEqual(Object.fromEntries(calls[5].url.searchParams), { force: "true", reassign: "4" });
  assert.equal(calls[6].url.searchParams.get("reassign"), "false");
  await assert.rejects(wp.getCurrentUser("edit"), { wordpressCode: "rest_forbidden" });
});

test("invalid user filters, writes and deletion choices fail before transport", async () => {
  const { wp, calls } = offline();
  for (const args of [
    { roles: "editor" },
    { searchColumns: ["foo"] },
    { who: "all" },
    { include: [1, 1] },
    { order: "up" },
    { search: false },
    { orderBy: "title" },
    { page: 1, offset: 1 },
  ]) {
    await assert.rejects(wp.getUsers(args));
  }
  await assert.rejects(wp.createUser({ username: "member", email: "e@example.org" }), /password/);
  for (const body of [{ username: "x" }, { name: 1 }, { password: "" }, { roles: [false] }, {}])
    await assert.rejects(wp.updateUser(2, body));
  for (const opts of [
    { force: false, reassign: 4 },
    { force: true },
    { force: true, reassign: 2 },
    { force: true, reassign: 0 },
  ])
    await assert.rejects(wp.deleteUser(2, opts));
  await assert.rejects(wp.getUser(0));
  assert.equal(calls.length, 0);
});

const rev = {
  id: 31,
  parent: 5,
  author: 2,
  date_gmt: "2026-02-01T00:00:00",
  title: { raw: "", rendered: "Title" },
  content: { rendered: "<p>body</p>" },
  excerpt: { raw: "summary" },
};
for (const kind of ["Post", "Page"]) {
  test(kind + " revisions use their parent path and preserve raw text and pagination", async () => {
    const { wp, calls } = offline([
      page([rev]),
      rev,
      page([rev], 2, 2),
      page([{ id: 34, parent: 5 }], 2, 2),
      rev,
      receipt(rev),
    ]);
    const base = kind.toLowerCase() + "s/5/revisions";
    const result = await wp["get" + kind + "Revisions"](5, { orderBy: "includeSlugs", exclude: [7], search: "term" });
    assert.equal(route(calls[0]), base);
    assert.deepEqual(Object.fromEntries(calls[0].url.searchParams), {
      orderby: "include_slugs",
      "exclude[]": "7",
      search: "term",
      per_page: "10",
    });
    assert.equal(result.items[0].dateGmt, rev.date_gmt);
    const item = await wp["get" + kind + "Revision"](5, 31, { context: "edit" });
    assert.equal(item.title, "");
    assert.equal(item.content, "<p>body</p>");
    assert.equal(item.excerpt, "summary");
    assert.equal(route(calls[1]), base + "/31");
    assert.equal(calls[1].url.searchParams.get("context"), "edit");
    const rows = await Array.fromAsync(wp["iterate" + kind + "Revisions"](5, { offset: 0, perPage: 1 }));
    assert.deepEqual(
      rows.map((r) => r.id),
      [31, 34],
    );
    assert.equal(calls[3].url.searchParams.get("offset"), "1");
    const removed = await wp["delete" + kind + "Revision"](5, 31, { force: true });
    assert.equal(removed.previous.excerpt, "summary");
    assert.deepEqual(
      calls.slice(4).map((c) => [c.method, route(c)]),
      [
        ["GET", base + "/31"],
        ["DELETE", base + "/31"],
      ],
    );
    assert.equal(calls[5].url.searchParams.get("force"), "true");
  });
}

test("revision reads distinguish empty results, errors and mismatches before deletion", async () => {
  const { wp, calls } = offline([
    page([], 0, 0),
    denied(),
    { ...rev, parent: 6 },
    { ...rev, id: 32 },
    rev,
    receipt({ ...rev, id: 32 }),
  ]);
  await assert.rejects(wp.getPostRevisions(0));
  await assert.rejects(wp.getPageRevisions(5, { type: "book" }));
  await assert.rejects(wp.getPageRevision(5, 0));
  await assert.rejects(wp.getPostRevision(5, 31, { context: "invalid" }));
  await assert.rejects(wp.deletePostRevision(5, 31, { force: false }));
  assert.equal(calls.length, 0);
  assert.deepEqual((await wp.getPageRevisions(5)).items, []);
  await assert.rejects(wp.getPostRevision(5, 31), { wordpressCode: "rest_forbidden" });
  await assert.rejects(wp.deletePageRevision(5, 31, { force: true }), /parent/);
  await assert.rejects(wp.deletePageRevision(5, 31, { force: true }), /revision id/);
  assert.ok(calls.every((c) => c.method === "GET"));
  await assert.rejects(wp.deletePageRevision(5, 31, { force: true }), /not confirmed/);
});
