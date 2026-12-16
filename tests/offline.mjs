import { WordPressClient, createWordPress } from "../dist/index.js";

export const baseUrl = "https://sdk.invalid/blog";

export function offline(replies = [], options = {}) {
  const calls = [];
  const client = new WordPressClient({
    baseUrl,
    communication: { retryAttempts: 0 },
    ...options,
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

export function page(rows, total = rows.length, pages = 1) {
  return Response.json(rows, { headers: { "X-WP-Total": String(total), "X-WP-TotalPages": String(pages) } });
}
