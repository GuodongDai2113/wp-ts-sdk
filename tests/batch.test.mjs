import test from "node:test";
import assert from "node:assert/strict";
import { executeWordPressBatch, WordPressError } from "../dist/index.js";
import { offline } from "./offline.mjs";

const request = { method: "POST", path: "wp/v2/posts", query: { context: "edit" }, body: { title: "Draft" } };

const entries = ["a", "b", "c", "d"].map((id) => ({ id, request }));

const success = { status: 201, body: { id: 7 }, headers: { "X-Test": ["a", "b"] } };

const failure = { status: 400, body: { code: "invalid", message: "Bad title", data: { status: 400 } } };

test("batch correlates successes and WP failures with submitted IDs", async () => {
  const { client, calls } = offline([{ responses: [success, failure] }, { failed: "validation", responses: [null] }]);
  const result = await client.batch(entries.slice(0, 2));
  assert.equal(result.succeeded, 1);
  assert.equal(result.failed, 1);
  assert.equal(result.items[0].response.headers["x-test"], "a, b");
  assert.equal(result.items[1].id, "b");
  assert.ok(result.items[1].error instanceof WordPressError);
  assert.equal(JSON.parse(calls[0].body).requests[0].path, "/wp/v2/posts?context=edit");
  const aborted = await client.batch([entries[0]], { validation: "require-all-validate" });
  assert.equal(aborted.items[0].error.code, "BATCH_VALIDATION_ABORTED");
});

test("batch rejects incompatible items and ambiguous responses", async () => {
  const { client, calls } = offline([
    { responses: [] },
    { responses: [null] },
    { responses: [{ status: 999 }] },
    { responses: [{ ...success, headers: { bad: {} } }] },
  ]);
  assert.deepEqual(await client.batch([]), { items: [], succeeded: 0, failed: 0 });
  await assert.rejects(client.batch([entries[0], entries[0]]), /Duplicate/);
  await assert.rejects(client.batch(entries, { maxItems: 1 }), RangeError);
  for (const patch of [
    { method: "GET" },
    { body: [] },
    { body: { value: 1n } },
    { timeoutMs: 1 },
    { path: "" },
    { headers: { authorization: "x" } },
    { authenticated: false },
    { bodyFormat: "raw" },
  ])
    await assert.rejects(client.batch([entries[0], { id: "x", request: { ...request, ...patch } }]), TypeError);
  assert.equal(calls.length, 0);
  for (let i = 0; i < 4; i++) await assert.rejects(client.batch([entries[0]]), { code: "INVALID_BATCH_RESPONSE" });
});

test("uncertain confirmation stops later chunks but retains known outcomes", async () => {
  const { client, calls } = offline([{ responses: [success, failure, success] }]);
  const limits = { maxItems: 3, requestBytes: 1000, totalBytes: 2000 };
  /** 模拟首项确认回调抛错，检查同一批次的其他结果是否仍可用。 */
  const run = (opts) =>
    executeWordPressBatch(
      client,
      entries,
      "posts",
      (row, entry) => {
        if (entry.id === "a") throw new Error("unconfirmed");
        return row.id === 7;
      },
      { ...limits, ...opts },
    );
  await assert.rejects(run({ requestBytes: 10 }), /request size/);
  await assert.rejects(run({ totalBytes: 10 }), /total batch size/);
  assert.deepEqual(
    (await run()).map((x) => x.state),
    ["unknown", "failed", "succeeded", "notExecuted"],
  );
  assert.equal(calls.length, 1);
});
