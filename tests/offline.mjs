import { WordPressClient, createWordPress } from "../dist/index.js";

export const baseUrl = "https://sdk.invalid/blog";

/** 按请求顺序消耗预设响应。默认禁用重试，便于断言实际请求次数。 */
export function offline(replies = [], options = {}) {
  const calls = [];
  const client = new WordPressClient({
    baseUrl,
    communication: { retryAttempts: 0 },
    ...options,
    /** 先记录请求再模拟失败，让测试也能检查失败请求的地址和请求头。 */
    async fetchImplementation(url, init) {
      const reply = replies[calls.length];
      calls.push({ ...init, url: new URL(url), headers: new Headers(init.headers) });
      if (reply === undefined) throw new Error("Unexpected request " + url);
      if (reply instanceof Error) throw reply;
      return reply instanceof Response ? reply : Response.json(reply);
    },
  });
  return { client, calls, wp: createWordPress(client) };
}

/** 允许分页头与本页行数不同，以模拟多页集合或权限过滤后的空页。 */
export function page(rows, total = rows.length, pages = 1) {
  return Response.json(rows, { headers: { "X-WP-Total": String(total), "X-WP-TotalPages": String(pages) } });
}
