import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAccountManager } from "@jellydai/wp-ts-sdk/accounts";
import { WordPressClient } from "@jellydai/wp-ts-sdk/client";
import { createWordPress } from "@jellydai/wp-ts-sdk/includes";

test("Bound account clients retain the original site, authentication and batch support", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "wp-ts-includes-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const accounts = createAccountManager({ directory });
  const siteUrl = "https://example.invalid/blog";
  await accounts.create({ name: "demo", siteUrl, username: "tester", appPassword: "dummy" });
  const client = await accounts.createClient("demo", {
    /** 校验站点子目录与账号认证，所有请求均在本地返回。 */
    async fetchImplementation(url, init) {
      assert.equal(new URL(url).pathname, "/blog/wp-json/wp/v2/posts/8");
      assert.equal(
        new Headers(init.headers).get("authorization"),
        "Basic " + Buffer.from("tester:dummy").toString("base64"),
      );
      return Response.json({ id: 8, type: "post" });
    },
  });
  const wp = createWordPress(client);
  await accounts.update("demo", { name: "renamed" });
  const bound = wp.extend(({ client }) => client);
  assert.equal(bound, client);
  assert.deepEqual(bound.toJSON(), { name: "demo", siteUrl });
  assert.deepEqual(await bound.batch([]), { items: [], succeeded: 0, failed: 0 });
  assert.equal((await wp.getPost(8)).id, 8);
});

test("Public custom post queries resolve routes, pagination and entities", async () => {
  const client = new WordPressClient({
    /** 虚拟站点使用子目录，以便检查请求路径拼接。 */
    baseUrl: "https://example.invalid/blog",
    /** 在本地模拟含分页头的 WordPress 列表响应。 */
    async fetchImplementation(url) {
      const request = new URL(url);
      assert.equal(request.pathname, "/blog/wp-json/wp/v2/product");
      assert.equal(request.searchParams.get("page"), "2");
      assert.equal(request.searchParams.get("per_page"), "5");
      return Response.json([{ id: 8, title: { rendered: "Product" } }], {
        headers: { "X-WP-Total": "6", "X-WP-TotalPages": "2" },
      });
    },
  });
  const wp = createWordPress(client);
  wp.registerPostType("product", { showInRest: true });
  const result = await wp.getPosts({ type: "product", page: 2, perPage: 5 });
  assert.deepEqual(result.pagination, { total: 6, totalPages: 2 });
  assert.equal(result.items[0].id, 8);
  assert.equal(result.items[0].title, "Product");
});

test("Network failures allow read retries and a single write attempt by default", async () => {
  const methods = [];
  const client = new WordPressClient({
    /** 虚拟站点的所有请求均由本地函数接管。 */
    baseUrl: "https://example.invalid",
    /** 测试中关闭等待时间，仅允许一次额外尝试。 */
    communication: { retryAttempts: 1, retryDelayMs: 0 },
    /** 记录每次请求方法并模拟网络连接中断。 */
    async fetchImplementation(url, init) {
      methods.push(init.method);
      throw new Error("offline");
    },
  });
  const wp = createWordPress(client);
  await assert.rejects(wp.getPost(1), /Unable to complete/);
  await assert.rejects(wp.createPost({ title: "Test" }), /Unable to complete/);
  assert.deepEqual(methods, ["GET", "GET", "POST"]);
});
