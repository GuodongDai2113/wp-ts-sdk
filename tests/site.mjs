import assert from "node:assert/strict";
import { createWordPress, WordPressClient } from "@jellydai/wp-ts-sdk";

const baseUrl = process.argv[2];
if (!baseUrl) throw new Error("Provide the WordPress site URL.");
const api = createWordPress(new WordPressClient({ baseUrl, communication: { retryAttempts: 0 } })).native;
const { data: index } = await api.discovery.index();
assert.ok(index.namespaces?.includes("wp/v2"), "Missing wp/v2 namespace.");
assert.ok(index.routes, "Missing REST route index.");
const schema = await api.discovery.schema("wp/v2/posts");
assert.ok(schema.data.methods?.includes("GET"), "Missing GET method on posts.");
const { data: posts } = await api.posts.list({ _fields: ["id"], per_page: 1 });
assert.ok(Array.isArray(posts));
for (const [key, path] of [
  ["comments", "comments"],
  ["search", "search"],
  ["templates", "templates"],
  ["navigation", "navigation"],
  ["blocks", "blocks"],
  ["entityFields", "entity-fields"],
  ["entityActions", "entity-actions"],
]) {
  console.log(key, Object.hasOwn(index.routes, "/wp/v2/" + path) ? "registered" : "unavailable");
}
console.log("REST index, OPTIONS and public posts passed.");

/** 用固定示例值构造具体路径，绝不执行远程提供的正则表达式。 */
function examplePath(route) {
  const samples = {
    stylesheet: "theme",
    plugin: "hello/hello",
    name: "sample",
    namespace: "core",
    slug: "sample",
    type: "post",
    taxonomy: "category",
    location: "primary",
    status: "publish",
    collection: "core",
    uuid: "abc",
  };
  if (route.startsWith("/wp/v2/templates/") || route.startsWith("/wp/v2/template-parts/")) {
    samples.parent = "theme//single";
    if (!route.includes("(?P<parent>")) samples.id = "theme//single";
  }
  if (
    route.includes("/block-renderer/") ||
    route.startsWith("/wp-abilities/v1/abilities/") ||
    route.startsWith("/wp/v2/icons/")
  )
    samples.name = "core/sample";
  return route.replace(/\(\?P<(\w+)>.*?\)(?=\/|$)/g, (_, name) => (Object.hasOwn(samples, name) ? samples[name] : "1"));
}
// OPTIONS 校验路由匹配及方法声明，不会触发端点的写入回调。
if (process.argv[3] === "--routes") {
  const namespaces = new Set([
    "wp/v2",
    "wp-block-editor/v1",
    "wp-abilities/v1",
    "wp-site-health/v1",
    "oembed/1.0",
    "batch/v1",
  ]);
  const routes = Object.entries(index.routes).filter(
    ([key]) => key === "/" || Array.from(namespaces).some((ns) => key === "/" + ns || key.startsWith("/" + ns + "/")),
  );
  let passed = 0;
  let outages = 0;
  for (const [pattern, definition] of routes) {
    const path = examplePath(pattern);
    try {
      const result = await api.discovery.schema(path, { retryAttempts: 2 });
      outages = 0;
      assert.deepEqual(new Set(result.data.methods), new Set(definition.methods));
      passed++;
    } catch (error) {
      console.error("OPTIONS failed", path, error.status, error.wordpressCode ?? error.code);
      // 上游持续不可用时停止探测，避免把站点故障误报为所有路由都不支持。
      outages = error.status >= 500 ? outages + 1 : 0;
      if (outages >= 3) throw error;
    }
  }
  console.log("Core route checks", passed, "/", routes.length);
  assert.equal(passed, routes.length);
}
