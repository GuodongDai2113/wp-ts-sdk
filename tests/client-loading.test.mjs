import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createAccountManager } from "@jellydai/wp-ts-sdk/accounts";
import * as clientApi from "@jellydai/wp-ts-sdk/client";

test("The first account write loads the lock library lazily", async (t) => {
  const require = createRequire(import.meta.url);
  const lockPath = require.resolve("proper-lockfile");
  assert.equal("createAccountManager" in clientApi, false);
  assert.equal("fromSaved" in clientApi.WordPressClient, false);
  const siteUrl = "https://example.invalid";
  const client = new clientApi.WordPressClient({
    /** 使用虚拟站点地址。 */
    baseUrl: siteUrl,
    /** 模拟成功响应，避免访问网络。 */
    fetchImplementation: async () => Response.json([]),
  });
  await client.request({ method: "GET", path: "wp/v2/posts" });
  assert.equal(require.cache[lockPath], undefined);

  const directory = await mkdtemp(join(tmpdir(), "wp-ts-loading-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const manager = createAccountManager({ directory });
  assert.deepEqual(await manager.list(), []);
  assert.equal(require.cache[lockPath], undefined);
  await manager.create({ name: "test", siteUrl, username: "tester", appPassword: "dummy" });
  assert.ok(require.cache[lockPath]);
});
