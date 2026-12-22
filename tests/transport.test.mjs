import test from "node:test";
import assert from "node:assert/strict";
import { WordPressClient, WordPressError, HttpError, NetworkError, TimeoutError } from "../dist/index.js";
import { offline, baseUrl } from "./offline.mjs";

const read = { method: "GET", path: "/wp/v2/posts" };

const write = { ...read, method: "POST" };

for (const [mode, path] of [
  ["pretty", "/blog/wp-json/wp/v2/posts"],
  ["index", "/blog/index.php/wp-json/wp/v2/posts"],
  ["query", "/blog/index.php"],
]) {
  test(mode + " routes preserve array parameters and pagination", async () => {
    const { client, calls } = offline(
      [Response.json([], { headers: { "X-WP-Total": "12", "X-WP-TotalPages": "2" } })],
      { route: { mode } },
    );
    const result = await client.request({ ...read, query: { include: [2, 4], search: "中文 &", skip: null } });
    const { url } = calls[0];
    assert.equal(url.pathname, path);
    assert.equal(url.searchParams.get("rest_route"), mode === "query" ? read.path : null);
    assert.deepEqual(url.searchParams.getAll("include[]"), ["2", "4"]);
    assert.equal(url.searchParams.get("search"), "中文 &");
    assert.ok(!url.searchParams.has("skip"));
    assert.deepEqual(result.pagination, { total: 12, totalPages: 2 });
  });
}

test("invalid configuration and requests fail before transport", async () => {
  for (const options of [
    { name: " " },
    { communication: { retryAttempts: -1 } },
    { maxResponseBytes: 0 },
    { route: { mode: "query", prefix: "api" } },
    ...["bad", "ftp://a", "https://u:p@a", "https://a/?q"].map((baseUrl) => ({ baseUrl })),
  ])
    assert.throws(() => new WordPressClient({ baseUrl, ...options }), TypeError);
  const { client, calls } = offline();
  for (const patch of [
    { method: "TRACE" },
    { body: {} },
    { timeoutMs: 0 },
    { responseType: "html" },
    { query: { "rest.route[]": 1 } },
    { authenticated: false, query: { _wpnonce: 1 } },
    { headers: { Authorization: "x" } },
    { headers: { X_HTTP_METHOD_OVERRIDE: "POST" } },
    ...["//a", "https://a", "a?b", "%", "%2e%2e", "%252f"].map((path) => ({ path })),
  ])
    await assert.rejects(client.request({ ...read, ...patch }), TypeError);
  for (const patch of [
    { body: 1n },
    { body: {}, bodyFormat: "raw" },
    { body: {}, bodyFormat: "json", headers: { "content-type": "text/plain" } },
    { body: new ReadableStream(), retryAttempts: 1 },
  ])
    await assert.rejects(client.request({ ...write, ...patch }), TypeError);
  assert.equal(calls.length, 0);
});

test("anonymous multipart requests omit credentials and leave the boundary to fetch", async () => {
  const { client, calls } = offline([{}, {}], {
    authentication: { username: "user", applicationPassword: "pass" },
    defaultHeaders: { Cookie: "session", "X-WP-Nonce": "key" },
  });
  await client.request({ ...write, body: { title: "A" } });
  const form = new FormData();
  await client.request({
    ...write,
    authenticated: false,
    body: form,
    headers: { "Content-Type": "multipart/form-data" },
  });
  const [first, last] = calls;
  assert.equal(first.headers.get("authorization"), "Basic " + Buffer.from("user:pass").toString("base64"));
  assert.deepEqual(JSON.parse(first.body), { title: "A" });
  assert.equal(last.body, form);
  assert.equal(last.credentials, "omit");
  for (const key of ["authorization", "cookie", "x-wp-nonce", "content-type"]) assert.ok(!last.headers.has(key));
});

test("decoding honors response mode, empty status and byte limits", async () => {
  const { client } = offline([
    new Response(null, { status: 204 }),
    Response.json([1]),
    new Response("abc"),
    new Response("字"),
    new Response("x", { headers: { "content-length": "9" } }),
    new Response("{"),
  ]);
  assert.equal((await client.request(read)).data, undefined);
  assert.equal((await client.request({ ...read, responseType: "text" })).data, "[1]");
  assert.deepEqual((await client.request({ ...read, responseType: "bytes" })).data, Uint8Array.of(97, 98, 99));
  for (let i = 0; i < 2; i++)
    await assert.rejects(client.request({ ...read, maxResponseBytes: 2 }), { code: "RESPONSE_TOO_LARGE" });
  await assert.rejects(client.request({ ...read, responseType: "json" }), { code: "INVALID_JSON_RESPONSE" });
});

test("redirects, WP errors, transport failures and timeout remain distinct", async () => {
  const { client } = offline([
    new Response(null, { status: 302 }),
    Response.json({ code: "denied", message: "No", data: { status: 403 } }, { status: 403 }),
    new Error("offline"),
    new Response(new ReadableStream()),
  ]);
  await assert.rejects(client.request(read), { code: "UNSAFE_REDIRECT" });
  await assert.rejects(client.request(read), (e) => e instanceof WordPressError && e.wordpressCode === "denied");
  await assert.rejects(client.request(read), NetworkError);
  await assert.rejects(client.request({ ...read, timeoutMs: 10 }), TimeoutError);
  await assert.rejects(client.request({ ...read, signal: AbortSignal.abort() }), { name: "AbortError" });
});

test("retry transient reads once and never replay writes by default", async () => {
  /** 每次生成可独立读取的 503 响应，零秒退避让测试无需等待。 */
  const busy = () => new Response("busy", { status: 503, headers: { "retry-after": "0" } });
  const { client, calls } = offline([busy(), [7], busy()], { communication: { retryAttempts: 1, retryDelayMs: 0 } });
  assert.deepEqual((await client.request(read)).data, [7]);
  await assert.rejects(client.request(write), HttpError);
  assert.equal(calls.length, 3);
});
