import assert from "node:assert/strict";
import { test } from "node:test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, mkdir, readFile, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConfigStore, createAccountManager } from "@jellydai/wp-ts";
import { account } from "./fixture.mjs";

/** 每项测试独占临时目录，结束时只回收本次创建的目录。 */
async function workspace(t) {
  const root = await mkdtemp(join(tmpdir(), "wp-ts-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return join(root, "accounts");
}

test("首次并发写入时，四个独立进程共享密钥，所有账号均可解密", async (t) => {
  const directory = await workspace(t);
  const store = new ConfigStore({ directory });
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
  assert.equal((await store.listClients()).length, 12);
  for (const prefix of prefixes) {
    for (const id of [0, 1, 2]) {
      const name = prefix + id;
      assert.deepEqual(await store.getClient(name), account(name));
    }
  }
  assert.doesNotMatch(await readFile(join(directory, "accounts.json"), "utf8"), /fake-secret/);
  assert.deepEqual((await readdir(directory)).sort(), ["accounts.json", "accounts.key"]);
});

test("不同实例并发新增、改名和删除时保留全部变更", async (t) => {
  const directory = await workspace(t);
  const a = new ConfigStore({ directory });
  const b = new ConfigStore({ directory });
  await a.saveClient(account("old"));
  await b.saveClient(account("remove"));
  const key = await readFile(join(directory, "accounts.key"));
  await Promise.all([
    a.saveClient(account("new"), "old"),
    b.removeClient("remove"),
    a.saveClient(account("first")),
    b.saveClient(account("second")),
  ]);
  assert.deepEqual(
    (await a.listClients()).map(({ name }) => name),
    ["first", "new", "second"],
  );
  assert.deepEqual(await b.getClient("new"), account("new"));
  assert.deepEqual(await readFile(join(directory, "accounts.key")), key);
});

test("重名竞争只能成功一次，校验失败后立即释放锁", async (t) => {
  const directory = await workspace(t);
  const store = new ConfigStore({ directory });
  const results = await Promise.allSettled([store.saveClient(account("a")), store.saveClient(account("a"))]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.match(results.find((r) => r.status === "rejected").reason.message, /already exists/);
  await assert.rejects(store.removeClient("missing"), /not found/);
  assert.deepEqual((await readdir(directory)).sort(), ["accounts.json", "accounts.key"]);
  await store.removeClient("a");
  assert.deepEqual(await store.listClients(), []);
});

test("只读访问不建目录，过期锁可回收，损坏的账号文件保持原样", async (t) => {
  const directory = await workspace(t);
  const store = new ConfigStore({ directory });
  assert.deepEqual(await store.listClients(), []);
  await assert.rejects(readdir(directory), { code: "ENOENT" });
  const lock = join(directory, "accounts.json.lock");
  await mkdir(lock, { recursive: true });
  const old = new Date(Date.now() - 60000);
  await utimes(lock, old, old);
  await store.saveClient(account("a"));
  const file = join(directory, "accounts.json");
  await writeFile(file, "invalid");
  await assert.rejects(store.saveClient(account("b")), /Invalid account file/);
  assert.equal(await readFile(file, "utf8"), "invalid");
  await assert.rejects(readdir(lock), { code: "ENOENT" });
});

test("前端管理接口不返回凭据，局部改名可保留密码，切换身份必须重新提供密码", async (t) => {
  const directory = await workspace(t);
  const manager = createAccountManager({ directory });
  const store = new ConfigStore({ directory });
  const saved = await manager.create(account("alpha"));
  await manager.create(account("beta"));
  assert.deepEqual(saved, { name: "alpha", username: "tester", siteUrl: "https://example.invalid", passwordSet: true });
  assert.deepEqual(await manager.get("alpha"), saved);
  const result = await manager.query({ search: "TEST", page: 2, per_page: 1 });
  assert.deepEqual(result.pagination, { total: 2, totalPages: 2 });
  assert.equal(result.items[0].name, "beta");
  assert.equal((await manager.query({ search: "alp" })).items.length, 1);
  await assert.rejects(manager.query({ page: 0 }));
  await assert.rejects(manager.create(account("alpha")));
  await assert.rejects(manager.update("alpha", { name: "beta" }));
  const renamed = await manager.update("alpha", { name: "new" });
  assert.equal((await store.getClient("new")).appPassword, account("alpha").appPassword);
  assert.equal(await manager.get("alpha"), null);
  await assert.rejects(manager.update("new", { siteUrl: "https://other.invalid" }));
  await assert.rejects(manager.update("new", { username: "other" }));
  const changed = await manager.update("new", { username: "other", appPassword: "new-secret" });
  assert.equal((await store.getClient("new")).appPassword, "new-secret");
  assert.doesNotMatch(
    JSON.stringify([saved, renamed, changed, result, await manager.list()]),
    /appPassword|app_password|ciphertext|fake-secret|new-secret/,
  );
  await manager.remove("new");
  assert.equal(await manager.get("new"), null);
});
