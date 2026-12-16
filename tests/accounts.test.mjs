import assert from "node:assert/strict";
import { test } from "node:test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, mkdir, readFile, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WordPressClient, createAccountManager } from "@jellydai/wp-ts-sdk";
import { account } from "./fixture.mjs";

/** 每项测试独占临时目录，结束时只回收本次创建的目录。 */
async function workspace(t) {
  const root = await mkdtemp(join(tmpdir(), "wp-ts-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return join(root, "accounts");
}

test("Four concurrent writers share one key and can decrypt every account", async (t) => {
  const directory = await workspace(t);
  const store = createAccountManager({ directory });
  const prefixes = ["a", "b", "c", "d"];
  const script = 'import { writeGroup } from "./fixture.mjs"; await writeGroup(...process.argv.slice(1));';
  const results = await Promise.allSettled(
    prefixes.map((prefix) =>
      promisify(execFile)(process.execPath, ["--input-type=module", "-e", script, directory, prefix], {
        cwd: import.meta.dirname,
        timeout: 30000,
      }),
    ),
  );
  for (const result of results) if (result.status === "rejected") throw result.reason;
  assert.equal((await store.list()).length, 12);
  for (const prefix of prefixes) {
    for (const id of [0, 1, 2]) {
      const name = prefix + id;
      await verifyConnection(directory, account(name));
    }
  }
  assert.doesNotMatch(await readFile(join(directory, "accounts.json"), "utf8"), /fake-secret/);
  assert.deepEqual((await readdir(directory)).sort(), ["accounts.json", "accounts.key"]);
});

test("Concurrent additions, renames and deletions across instances preserve all changes", async (t) => {
  const directory = await workspace(t);
  const a = createAccountManager({ directory });
  const b = createAccountManager({ directory });
  await a.create(account("old"));
  await b.create(account("remove"));
  const key = await readFile(join(directory, "accounts.key"));
  await Promise.all([
    a.update("old", account("new")),
    b.remove("remove"),
    a.create(account("first")),
    b.create(account("second")),
  ]);
  assert.deepEqual(
    (await a.list()).map(({ name }) => name),
    ["first", "new", "second"],
  );
  await verifyConnection(directory, account("new"));
  assert.deepEqual(await readFile(join(directory, "accounts.key")), key);
});

test("Only one writer can claim a name and failed validation releases the lock", async (t) => {
  const directory = await workspace(t);
  const store = createAccountManager({ directory });
  const results = await Promise.allSettled([store.create(account("a")), store.create(account("a"))]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.match(results.find((r) => r.status === "rejected").reason.message, /already exists/);
  await assert.rejects(store.remove("missing"), /not found/);
  assert.deepEqual((await readdir(directory)).sort(), ["accounts.json", "accounts.key"]);
  await store.remove("a");
  assert.deepEqual(await store.list(), []);
});

test("Reads leave directories untouched, stale locks expire and corrupt files remain intact", async (t) => {
  const directory = await workspace(t);
  const store = createAccountManager({ directory });
  assert.deepEqual(await store.list(), []);
  await assert.rejects(readdir(directory), { code: "ENOENT" });
  const lock = join(directory, "accounts.json.lock");
  await mkdir(lock, { recursive: true });
  const old = new Date(Date.now() - 60000);
  await utimes(lock, old, old);
  await store.create(account("a"));
  const file = join(directory, "accounts.json");
  await writeFile(file, "invalid");
  await assert.rejects(store.create(account("b")), /Invalid account file/);
  assert.equal(await readFile(file, "utf8"), "invalid");
  await assert.rejects(readdir(lock), { code: "ENOENT" });
});

test("Account summaries omit credentials, renames preserve passwords and identity changes require a new password", async (t) => {
  const directory = await workspace(t);
  const manager = createAccountManager({ directory });
  const saved = await manager.create(account("alpha"));
  await manager.create(account("beta"));
  assert.deepEqual(saved, { name: "alpha", username: "tester", siteUrl: "https://example.invalid" });
  assert.deepEqual(await manager.get("alpha"), saved);
  assert.deepEqual(Object.keys(manager).sort(), ["create", "createClient", "get", "list", "remove", "update"]);
  assert.deepEqual((await manager.list())[0], saved);
  await assert.rejects(manager.create(account("alpha")));
  await assert.rejects(manager.update("alpha", { name: "beta" }));
  const renamed = await manager.update("alpha", { name: "new" });
  await verifyConnection(directory, { ...account("alpha"), name: "new" });
  assert.equal(await manager.get("alpha"), null);
  await assert.rejects(manager.update("new", { siteUrl: "https://other.invalid" }));
  await assert.rejects(manager.update("new", { username: "other" }));
  const changed = await manager.update("new", { username: "other", appPassword: "new-secret" });
  await verifyConnection(directory, { ...changed, appPassword: "new-secret" });
  assert.doesNotMatch(
    JSON.stringify([saved, renamed, changed, await manager.list()]),
    /appPassword|app_password|ciphertext|fake-secret|new-secret/,
  );
  await manager.remove("new");
  assert.equal(await manager.get("new"), null);
});

/** 通过模拟请求核对已保存账号的认证信息，不访问真实站点。 */
async function verifyConnection(directory, expected) {
  const client = await createAccountManager({ directory }).createClient(expected.name, {
    /** 同源子路径仅作用于本次连接。 */
    siteUrl: expected.siteUrl + "/blog",
    /** 在本地验证认证头并返回模拟响应。 */
    async fetchImplementation(url, init) {
      assert.ok(String(url).startsWith(expected.siteUrl + "/blog/"));
      const token = Buffer.from(expected.username + ":" + expected.appPassword).toString("base64");
      assert.equal(new Headers(init.headers).get("authorization"), "Basic " + token);
      return Response.json({});
    },
  });
  assert.deepEqual(client.toJSON(), { name: expected.name, siteUrl: expected.siteUrl + "/blog" });
  await client.request({ method: "GET", path: "wp/v2/posts" });
}

test("Public exports exclude storage internals, credential readers and legacy query helpers", async () => {
  for (const entry of [
    "@jellydai/wp-ts-sdk",
    "@jellydai/wp-ts-sdk/client",
    "@jellydai/wp-ts-sdk/accounts",
    "@jellydai/wp-ts-sdk/includes",
  ]) {
    const api = await import(entry);
    for (const key of [
      "AccountStore",
      "ConfigStore",
      "getCredentials",
      "listStoredClients",
      "getStoredClient",
      "queryStoredClients",
      "resolveWordPressClient",
      "createWordPressClient",
      "normalizeClientSiteUrl",
    ]) {
      assert.equal(key in api, false, key);
    }
  }
});

test("Saved accounts reject cross-origin overrides and missing keys still allow safe summary reads", async (t) => {
  const directory = await workspace(t);
  const manager = createAccountManager({ directory });
  const saved = await manager.create(account("main"));
  await assert.rejects(manager.createClient("missing"), /not found/);
  await assert.rejects(manager.createClient("main", { siteUrl: "https://other.invalid" }), /same origin/);
  const file = join(directory, "accounts.json");
  const original = await readFile(file);
  await rm(join(directory, "accounts.key"));
  assert.deepEqual(await manager.get("main"), saved);
  assert.deepEqual(await manager.list(), [saved]);
  await assert.rejects(manager.createClient("main"), /key is missing/);
  await assert.rejects(manager.create(account("another")), /key is missing/);
  assert.deepEqual(await readFile(file), original);
  assert.deepEqual(await readdir(directory), ["accounts.json"]);
});

test("Existing and new clients retain their own site and identity after account changes", async (t) => {
  const manager = createAccountManager({ directory: await workspace(t) });
  const original = account("first");
  const updated = { ...account("second"), siteUrl: "https://second.invalid", username: "editor" };
  const calls = [];
  /** 记录模拟请求使用的站点和认证头，不访问实际站点。 */
  async function fetchImplementation(url, init) {
    calls.push([new URL(url).origin, new Headers(init.headers).get("authorization")]);
    return Response.json({});
  }
  await manager.create(original);
  const first = await manager.createClient(original.name, { fetchImplementation });
  await manager.update(original.name, updated);
  const second = await manager.createClient(updated.name, { fetchImplementation });
  await manager.remove(updated.name);
  await assert.rejects(manager.createClient(updated.name), /not found/);

  for (const [client, expected] of [
    [first, original],
    [second, updated],
  ]) {
    assert.ok(client instanceof WordPressClient);
    assert.deepEqual(JSON.parse(JSON.stringify(client)), { name: expected.name, siteUrl: expected.siteUrl });
    await client.request({ method: "GET", path: "wp/v2/posts" });
    const token = Buffer.from(expected.username + ":" + expected.appPassword).toString("base64");
    assert.deepEqual(calls.shift(), [expected.siteUrl, "Basic " + token]);
  }
});
