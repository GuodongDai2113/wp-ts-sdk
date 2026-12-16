/**
 * 仅手动运行的本机 WordPress 集成测试，避免默认单元测试依赖站点或账号。
 * 构建后执行 node --test tests/jd-local.integration.mjs。
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { lookup } from "node:dns/promises";
import { WordPressClient, WordPressError, createAccountManager } from "@jellydai/wp-ts-sdk/core";

const baseUrl = "http://jd.local";
const communication = { retryAttempts: 0, requestTimeoutMs: 10000 };
const client = new WordPressClient({ baseUrl, communication });

test("REST 索引声明站点地址、应用密码和批处理协议", async () => {
  const { status, data } = await client.request({ method: "GET", path: "" });
  assert.equal(status, 200);
  assert.equal(data.home, baseUrl);
  assert.ok(data.authentication["application-passwords"]);
  const requests = data.routes["/batch/v1"].endpoints[0].args.requests;
  assert.equal(requests.maxItems, 25);
  assert.deepEqual(requests.items.properties.method.enum, ["POST", "PUT", "PATCH", "DELETE"]);
});

test("三种固定链接模式查询同一分类，兼容 PHP 数组查询参数", async () => {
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

test("同一客户端在已登录和匿名访问之间切换，认证仅发送至本机站点", async () => {
  const addresses = await lookup("jd.local", { all: true });
  assert.ok(addresses.length && addresses.every(({ address }) => ["::1", "127.0.0.1"].includes(address)));
  const accounts = (await createAccountManager().list()).filter((a) => a.siteUrl === baseUrl);
  assert.equal(accounts.length, 1, "需要唯一的 http://jd.local 本机测试账号");
  const site = await WordPressClient.fromSaved(accounts[0].name, { communication });
  const request = { method: "GET", path: "wp/v2/users/me", query: { _fields: "id" } };
  const first = await site.request(request);
  assert.ok(first.data.id > 0);
  await assert.rejects(site.request({ ...request, authenticated: false }), {
    status: 401,
    wordpressCode: "rest_not_logged_in",
  });
  assert.deepEqual((await site.request(request)).data, first.data);
});

test("媒体列表按响应头解析分页，允许当前页因可见性过滤而为空", async () => {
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

test("真实参数校验错误保留 WordPress 错误码和脱敏地址", async () => {
  await assert.rejects(client.request({ method: "GET", path: "wp/v2/posts", query: { per_page: 0 } }), (error) => {
    assert.ok(error instanceof WordPressError);
    assert.equal(error.wordpressCode, "rest_invalid_param");
    assert.equal(error.status, 400);
    assert.equal(error.details.url, baseUrl + "/wp-json/wp/v2/posts");
    return true;
  });
});

test("匿名批处理仅访问无效文章 ID 和不存在的路由，区分校验中止与逐项失败", async () => {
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
