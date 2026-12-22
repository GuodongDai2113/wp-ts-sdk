import test from "node:test";
import assert from "node:assert/strict";
import { offline, page } from "./offline.mjs";
import { TimeoutError } from "@jellydai/wp-ts-sdk";

test("路径参数不能被请求体、查询或表单覆盖", async () => {
  const {
    wp: { native: a },
    calls,
  } = offline([{}, {}]);
  const form = new FormData();
  form.append("id[]", "7");
  for (const operation of [
    () => a.posts.update(1, { id: 2 }),
    () => a.users.get("me", { id: 3 }),
    () => a.pages.revisions(1).list({ parent: 5 }),
    () => a.posts.autosaves(2).create({ id: 5 }),
    () => a.templates.get("theme//single", { id: "other" }),
    () => a.media.update(2, form),
    () => a.fontFaces(1).list({ "font.family.id": 2 }),
    () => a.applicationPasswords("me").list({ user_id: 2 }),
    () => a.blockTypes.get("core/image", { namespace: "test" }),
    () => a.types.get("page", { type: "post" }),
    () => a.plugins.update("hello/hello", { plugin: "other", status: "active" }),
    () => a.themes.get("theme", { stylesheet: "other" }),
    () => a.posts.update(1, { toJSON: () => ({ id: 3 }) }),
    () => a.postType("book", "library/v1").update(3, { id: 7 }),
  ])
    assert.throws(operation, TypeError);
  assert.equal(calls.length, 0);
  await a.pages.update(3, { parent: 4 });
  await a.pages.autosaves(3).create({ parent: 4 });
});

test("运行时拒绝不完整的写入与非法分页", () => {
  const {
    wp: { native: a },
    calls,
  } = offline();
  for (const operation of [
    () => a.users.delete(1, { force: true }),
    () => a.users.delete(1, { reassign: false }),
    () => a.users.delete(1, { force: true, reassign: 1 }),
    () => a.users.delete("me", { force: true, reassign: 0 }),
    () => a.users.create({ username: "test" }),
    () => a.tags.create({ name: " " }),
    () => a.posts.update(2, []),
    () => a.posts.create(),
    () => a.media.create(new FormData()),
    () => a.media.sideload(1, {}),
    () => a.applicationPasswords(1).delete("abc"),
    () => a.posts.delete(2, { force: "false" }),
    () => a.posts.list({ page: 0 }),
    () => a.posts.list({ per_page: 101 }),
    () => a.posts.list({ page: 1, offset: 1 }),
  ])
    assert.throws(operation);
  assert.equal(calls.length, 0);
});

test("自动分页遵守初始上限、偏移和取消信号", async () => {
  const {
    wp: { native: a },
    calls,
  } = offline([page([1, 2], 4, 2), page([3, 4], 8, 4), page([5, 6], 4, 2), [], page([1, 2], 4, 2)]);
  assert.deepEqual(await a.posts.all({ offset: 1, per_page: 2 }), [2, 3, 4]);
  assert.equal(calls[1].url.searchParams.get("page"), "2");
  assert.deepEqual(await a.posts.all({}, { maxItems: 1 }), [5]);
  await assert.rejects(a.posts.all(), /pagination/);
  await assert.rejects(a.posts.all({}, { maxItems: 0 }), TypeError);
  const controller = new AbortController();
  const iterator = a.posts.iterate({}, { signal: controller.signal });
  assert.equal((await iterator.next()).value, 1);
  controller.abort();
  await assert.rejects(iterator.next(), { name: "AbortError" });
  assert.equal(calls.length, 5);
  assert.equal(a.types.iterate, undefined);
});

test("观察回调不暴露正文、路径与查询，回调异常不影响结果", async () => {
  const events = [];
  const hooks = Object.fromEntries(
    ["onRequest", "onResponse", "onRetry", "onError"].map((name) => [
      name,
      (event) => {
        events.push([name, event]);
        if (name === "onRequest") throw Error("observer");
        return Promise.reject(Error("observer"));
      },
    ]),
  );
  const { client } = offline(
    [new Response("", { status: 503 }), {}, new Response("", { status: 400 }), new Response("ok")],
    { hooks, communication: { retryAttempts: 1, retryDelayMs: 0 } },
  );
  await client.request({ method: "GET", path: "private", query: { password: "secret" } });
  await assert.rejects(client.request({ method: "POST", path: "private", body: { private: "secret" } }));
  await client.download({ path: "private" }, () => {});
  assert.deepEqual(
    events.map(([name]) => name),
    ["onRequest", "onRetry", "onResponse", "onRequest", "onError", "onRequest", "onResponse"],
  );
  assert.equal(events[2][1].attempt, 2);
  assert.equal(events[1][1].status, 503);
  assert.doesNotMatch(JSON.stringify(events), /secret|private|password/);
});

test("总时限覆盖退避，客户端和单次调用均可取消", async () => {
  const controller = new AbortController();
  const { wp, client, calls } = offline([new Response("", { status: 503 })], {
    signal: controller.signal,
    communication: { retryAttempts: 2, retryDelayMs: 500 },
  });
  await assert.rejects(wp.native.posts.list({}, { totalTimeoutMs: 20 }), TimeoutError);
  await assert.rejects(wp.native.posts.get(1, {}, { signal: AbortSignal.abort() }), { name: "AbortError" });
  controller.abort();
  await assert.rejects(wp.getPosts(), { name: "AbortError" });
  await assert.rejects(
    client.batch([{ id: "1", request: { method: "POST", path: "wp/v2/posts", body: { title: "test" } } }]),
    { name: "AbortError" },
  );
  assert.equal(calls.length, 1);
});
