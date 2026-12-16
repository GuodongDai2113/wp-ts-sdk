import assert from "node:assert/strict";
import { test } from "node:test";
import { ClientError, WordPressClient, WordPressError } from "@jellydai/wp-ts-sdk/client";
import { createBatchRequest, chunkBatchEntries } from "../dist/client/rest/batch.js";

test("Public exports expose client errors and SDK operations while keeping batch helpers private", async () => {
  const sdk = await import("@jellydai/wp-ts-sdk");
  assert.equal(sdk.ClientError, ClientError);
  const error = new ClientError("Test");
  assert.equal(error.name, "ClientError");
  assert.equal(error.code, "CLIENT_ERROR");
  for (const subclass of [sdk.NetworkError, sdk.TimeoutError, sdk.HttpError, sdk.WordPressError]) {
    assert.ok(subclass.prototype instanceof ClientError);
  }
  for (const api of [sdk, await import("@jellydai/wp-ts-sdk/client"), await import("@jellydai/wp-ts-sdk/includes")]) {
    for (const key of [
      "CoreError",
      "normalizeBaseUrl",
      "createBatchRequest",
      "chunkBatchEntries",
      "chunkWordPressBatchEntries",
      "batchItemResponse",
    ]) {
      assert.equal(key in api, false, key);
    }
  }
  await assert.rejects(import("@jellydai/wp-ts-sdk/client/internal"), { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" });
});

const baseUrl = "https://example.invalid/blog";
const path = "wp/v2/posts";
const read = { method: "GET", path };

/** 创建仅使用模拟传输的客户端，收集每次尝试供断言使用。 */
function fixture(options = {}, reply = () => Response.json({})) {
  const calls = [];
  const client = new WordPressClient({
    baseUrl,
    /** 测试无需真实等待退避。 */
    communication: { retryDelayMs: 0 },
    ...options,
    /** 记录已规范化的请求，返回本地模拟响应。 */
    async fetchImplementation(url, init) {
      calls.push({ url: new URL(url), ...init });
      return reply(calls.length);
    },
  });
  return { calls, client };
}

/** 创建可用于原生批处理的写入测试项。 */
function item(id, request = {}) {
  return { id: String(id), request: { method: "POST", path, ...request } };
}

test("Invalid method, route and response mode overrides fail before dispatch", async () => {
  const { client, calls } = fixture();
  for (const key of ["_method", ".method", "_method[]", "_envelope", "_jsonp", "rest_route", "rest.route"]) {
    await assert.rejects(client.request({ ...read, query: { [key]: "POST" } }), /Reserved/);
  }
  for (const key of ["X-HTTP-Method-Override", "X_HTTP_METHOD_OVERRIDE"]) {
    await assert.rejects(client.request({ ...read, headers: { [key]: "POST" } }), /override/);
  }
  assert.equal(calls.length, 0);
  const defaults = fixture({ defaultHeaders: { "X-HTTP-Method-Override": "DELETE" } });
  await assert.rejects(defaults.client.request(read), /override/);
  assert.equal(defaults.calls.length, 0);
});

test("Anonymous requests strip default and per-request credentials without affecting later authentication", async () => {
  const { client, calls } = fixture({
    authentication: { bearerToken: "demo" },
    defaultHeaders: { Cookie: "session=test", "X-WP-Nonce": "test" },
  });
  await client.request({ ...read, authenticated: false, headers: { cookie: "other", X_WP_Nonce: "other" } });
  assert.equal(calls[0].credentials, "omit");
  assert.deepEqual(calls[0].headers, { accept: "application/json" });
  await assert.rejects(client.request({ ...read, authenticated: false, query: { _wpnonce: "test" } }), /Reserved/);
  await client.request(read);
  assert.equal(calls[1].headers.authorization, "Bearer demo");
  assert.equal(calls[1].headers.cookie, "session=test");
  assert.equal(calls[1].headers["x-wp-nonce"], "test");
});

test("All three permalink modes preserve site subdirectories and array parameters", async () => {
  for (const suffix of ["?", "#", "?x", "#x"]) assert.throws(() => new WordPressClient({ baseUrl: baseUrl + suffix }));
  for (const [route, expected] of [
    [undefined, "/blog/wp-json/"],
    [{ mode: "index", prefix: "api" }, "/blog/index.php/api/"],
    [{ prefix: "rest" }, "/blog/rest/"],
    [{ mode: "query" }, "/blog/index.php"],
  ]) {
    const { client, calls } = fixture({ route });
    await client.request({ ...read, path: path + "/%E2%9C%93", query: { include: [1, 2] } });
    const { url } = calls[0];
    assert.deepEqual(url.searchParams.getAll("include[]"), ["1", "2"]);
    if (route?.mode === "query") {
      assert.equal(url.pathname, expected);
      assert.equal(url.searchParams.get("rest_route"), "/" + path + "/✓");
    } else assert.equal(decodeURIComponent(url.pathname), expected + path + "/✓");
  }
  for (const prefix of ["../api", "//other", "%2e%2e", ""]) assert.throws(() => fixture({ route: { prefix } }));
});

test("Batch validation checks methods, request options, item counts and chunk limits", async () => {
  const { client, calls } = fixture();
  for (const method of ["GET", "HEAD", "OPTIONS"]) await assert.rejects(client.batch([item(1, { method })]), /method/);
  for (const method of ["POST", "PATCH", "PUT", "DELETE"])
    assert.equal(createBatchRequest([item(1, { method })]).body.requests[0].method, method);
  for (const request of [
    { timeoutMs: 1 },
    { bodyFormat: "raw" },
    { authenticated: false, headers: { Cookie: "test" } },
    { body: { toJSON: () => [] } },
  ])
    assert.throws(() => createBatchRequest([item(1, request)]));
  const entries = Array.from({ length: 26 }, (_, i) => item(i));
  await assert.rejects(client.batch(entries, { validation: "require-all-validate" }), RangeError);
  assert.equal(calls.length, 0);
  assert.equal(createBatchRequest(entries, { maxItems: 26 }).body.requests.length, 26);
  assert.deepEqual(
    chunkBatchEntries(entries, "Test", { requestBytes: 5000, totalBytes: 10000, maxItems: 10 }).map((c) => c.length),
    [10, 10, 6],
  );
});

test("Batch responses preserve query routes, numeric headers and per-item errors", async () => {
  const { client, calls } = fixture({ route: { mode: "query" } }, () =>
    Response.json(
      {
        responses: [
          { status: 201, headers: { "X-WP-Total": 3, "X-WP-TotalPages": 1 }, body: { id: 1 } },
          { status: 403, body: { code: "rest_forbidden", message: "Access denied" } },
        ],
      },
      { status: 207 },
    ),
  );
  const result = await client.batch([item(1, { query: { context: "edit" } }), item(2)]);
  assert.equal(calls[0].url.searchParams.get("rest_route"), "/batch/v1");
  assert.equal(result.succeeded, 1);
  assert.equal(result.failed, 1);
  const response = result.items[0].response;
  assert.equal(new URL(response.url).searchParams.get("rest_route"), "/wp/v2/posts");
  assert.equal(new URL(response.url).searchParams.get("context"), "edit");
  assert.deepEqual(response.pagination, { total: 3, totalPages: 1 });
  assert.ok(result.items[1].error instanceof WordPressError);
});

test("Validation failure preserves unexecuted items and prevents batch replay", async () => {
  const { client, calls } = fixture({}, () =>
    Response.json(
      {
        failed: "validation",
        responses: [null, { status: 400, body: { code: "rest_invalid_param", message: "Invalid parameter" } }],
      },
      { status: 207 },
    ),
  );
  const result = await client.batch([item(1), item(2)], { validation: "require-all-validate" });
  assert.equal(result.items[0].error.code, "BATCH_VALIDATION_ABORTED");
  assert.equal(result.items[1].error.wordpressCode, "rest_invalid_param");
  assert.equal(calls.length, 1);
});

test("Excessive server delays stop retries and preserve error context", async () => {
  for (const status of [429, 503, 501, 505]) {
    const { client, calls } = fixture(
      {},
      () =>
        new Response("invalid", {
          status,
          statusText: "test",
          headers: { "Content-Type": "application/json", "Retry-After": "120" },
        }),
    );
    await assert.rejects(client.request(read), { status, statusText: "test", retryAfter: "120" });
    assert.equal(calls.length, 1);
  }
  const { client, calls } = fixture({}, (n) =>
    n === 1
      ? Response.json({ code: "busy", message: "Try again later" }, { status: 503, headers: { "Retry-After": "0" } })
      : Response.json({}),
  );
  await client.request(read);
  assert.equal(calls.length, 2);
});

test("The client rejects timer overflow and invalid JSON headers", async () => {
  const overflow = 2 ** 31;
  assert.throws(() => fixture({ communication: { requestTimeoutMs: overflow } }));
  const { client, calls } = fixture();
  await assert.rejects(client.request({ ...read, timeoutMs: overflow }), TypeError);
  await assert.rejects(
    client.request({ method: "POST", path, bodyFormat: "json", body: {}, headers: { "Content-Type": "text/plain" } }),
    /Content-Type/,
  );
  assert.equal(calls.length, 0);
});

test("Network error URLs omit query parameters", async () => {
  const { client } = fixture({ communication: { retryAttempts: 0 } }, () => {
    throw new Error("offline");
  });
  await assert.rejects(client.request({ ...read, query: { token: "test" } }), {
    details: { method: "GET", url: baseUrl + "/wp-json/" + path },
  });
});

test("Timeouts cover response streams and explicit cancellation prevents retries", async () => {
  const { client, calls } = fixture({ communication: { retryAttempts: 0 } }, () => new Response(new ReadableStream()));
  await assert.rejects(client.request({ ...read, timeoutMs: 20 }), { code: "REQUEST_TIMEOUT" });
  const controller = new AbortController();
  controller.abort(new Error("Read canceled"));
  await assert.rejects(client.request({ ...read, signal: controller.signal }), /Read canceled/);
  assert.equal(calls.length, 1);
});

test("Malformed error bodies preserve status and sanitized URLs while size limits apply independently", async () => {
  const { client } = fixture(
    {},
    () => new Response("bad", { status: 400, headers: { "Content-Type": "application/json" } }),
  );
  await assert.rejects(client.request({ ...read, query: { token: "test" } }), {
    status: 400,
    details: { url: baseUrl + "/wp-json/" + path },
  });
  await assert.rejects(client.request({ ...read, maxResponseBytes: 2 }), { code: "RESPONSE_TOO_LARGE" });
});
