import type { ListResult } from "./rest/response.js";

/** 按需加载集合，页码模式以首次返回的总页数为上限，偏移模式按实际条数推进。 */
export async function* iterateCollection<T>(
  read: (page: number | undefined, offset: number | undefined) => Promise<ListResult<T>>,
  page = 1,
  offset?: number,
): AsyncGenerator<T> {
  let last = Infinity;
  while (true) {
    const { items, pagination } = await read(offset === undefined ? page : undefined, offset);
    if (!items.length) return;
    yield* items;
    if (offset === undefined) {
      last = Math.min(last, pagination.totalPages);
      if (page >= last) return;
      page++;
    } else {
      last = Math.min(last, pagination.total);
      offset += items.length;
      if (offset >= last) return;
    }
  }
}
