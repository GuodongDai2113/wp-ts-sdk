import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAccountManager } from "../dist/index.js";
import { baseUrl } from "./offline.mjs";

async function storage(t) {
  const directory = await mkdtemp(join(tmpdir(), "sdk-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return { manager: createAccountManager({ directory }), file: join(directory, "accounts.json") };
}

const input = { name: "one", siteUrl: baseUrl, username: "editor", appPassword: "test-secret" };

test("concurrent writes retain both accounts and renames preserve encrypted credentials", async (t) => {
  const { manager: m, file } = await storage(t);
  assert.deepEqual(await m.list(), []);
  await Promise.all([m.create(input), m.create({ ...input, name: "two" })]);
  assert.deepEqual(
    (await m.list()).map((a) => a.name),
    ["one", "two"],
  );
  assert.ok(!(await readFile(file, "utf8")).includes(input.appPassword));
  await assert.rejects(m.create(input), /already exists/);
  await assert.rejects(m.update("one", { name: "two" }), /already exists/);
  await assert.rejects(m.update("one", { username: "new" }), /password/);
  await m.update("one", { name: "three" });
  assert.equal(await m.get("one"), null);
  assert.deepEqual(await m.get("three"), { name: "three", siteUrl: baseUrl, username: "editor" });
  await assert.rejects(m.createClient("three", { siteUrl: "https://other.invalid" }), /same origin/);
  let auth;
  const client = await m.createClient("three", {
    fetchImplementation: async (_, init) => {
      auth = new Headers(init.headers).get("authorization");
      return Response.json({});
    },
  });
  await client.request({ method: "GET", path: "posts" });
  assert.equal(auth, "Basic " + Buffer.from("editor:test-secret").toString("base64"));
  await m.remove("three");
  await assert.rejects(m.createClient("three"), /not found/);
});

test("reject invalid changes without overwriting unreadable data", async (t) => {
  const { manager: m, file } = await storage(t);
  await assert.rejects(m.create({ ...input, name: "" }), TypeError);
  await assert.rejects(m.update("one", {}), TypeError);
  await assert.rejects(m.remove("missing"), /not found/);
  await writeFile(file, '{"version":2}');
  await assert.rejects(m.create(input), /format/);
  assert.equal(await readFile(file, "utf8"), '{"version":2}');
});
