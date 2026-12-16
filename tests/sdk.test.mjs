import assert from "node:assert/strict";
import { test } from "node:test";
import { WordPressClient } from "@jellydai/wp-ts-sdk/client";
import { createWordPress } from "@jellydai/wp-ts-sdk/includes";

test("通过公开入口查询自定义文章，正确转换路由、分页和实体", async () => {
  const client = new WordPressClient({
    /** 虚拟站点使用子目录，以便检查请求路径拼接。 */
    baseUrl: "https://example.invalid/blog",
    /** 在本地模拟含分页头的 WordPress 列表响应。 */
    async fetchImplementation(url) {
      const request = new URL(url);
      assert.equal(request.pathname, "/blog/wp-json/wp/v2/product");
      assert.equal(request.searchParams.get("page"), "2");
      assert.equal(request.searchParams.get("per_page"), "5");
      return Response.json([{ id: 8, title: { rendered: "产品" } }], {
        headers: { "X-WP-Total": "6", "X-WP-TotalPages": "2" },
      });
    },
  });
  const wp = createWordPress(client);
  wp.register_post_type("product", { show_in_rest: true });
  const result = await wp.get_posts({ post_type: "product", paged: 2, posts_per_page: 5 });
  assert.deepEqual(result.pagination, { total: 6, totalPages: 2 });
  assert.equal(result.items[0].ID, 8);
  assert.equal(result.items[0].post_title, "产品");
});

test("网络故障时允许重试读取，默认只提交一次写入", async () => {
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
  await assert.rejects(wp.get_post(1), /Unable to complete/);
  await assert.rejects(wp.wp_insert_post({ post_title: "测试" }), /Unable to complete/);
  assert.deepEqual(methods, ["GET", "GET", "POST"]);
});
