import type { ListResult } from "./response.js";

/** 按需加载集合，页码模式以首次返回的总页数为上限，偏移模式按请求窗口推进，权限过滤后的空页不代表遍历结束。 */
export async function* iterateCollection<T>(
  read: (page: number | undefined, offset: number | undefined) => Promise<ListResult<T>>,
  page = 1,
  offset?: number,
  windowSize?: number,
): AsyncGenerator<T> {
  let last = Infinity;
  while (true) {
    const { items, pagination } = await read(offset === undefined ? page : undefined, offset);
    yield* items;
    if (offset === undefined) {
      last = Math.min(last, pagination.totalPages);
      if (page >= last) return;
      page++;
    } else {
      last = Math.min(last, pagination.total);
      if (windowSize === undefined || !Number.isSafeInteger(windowSize) || windowSize < 1)
        throw new TypeError("Invalid offset window.");
      offset += windowSize;
      if (offset >= last) return;
    }
  }
}
