import type { NativeSelection } from "./selection.js";
export type { NativeSelection, NativeListSelection } from "./selection.js";
import { iterateCollection, preparePagination } from "../controllers/core/pagination.js";
import { toListResult } from "../controllers/core/response.js";
import type { NativeQuery, NativeOptions, NativeSend } from "./transport.js";

export type NativePageOptions = NativeOptions & { maxItems?: number };

/** 只在返回分页头的数组集合上暴露自动翻页，按首次统计限定遍历范围。 */
export function pagination<T, Q extends NativeQuery = NativeQuery>(send: NativeSend, path: string) {
  async function* iterate<const F extends Q = Q>(
    query?: F,
    options: NativePageOptions = {},
  ): AsyncGenerator<NativeSelection<T, F>> {
    const { maxItems = 10000, signal } = options;
    if (!Number.isSafeInteger(maxItems) || maxItems < 1) throw new TypeError("Invalid item limit.");
    const params = { ...query };
    const window = preparePagination({ page: params.page, offset: params.offset, perPage: params.per_page }, true);
    let skip = window.skip,
      count = 0;
    const pages = iterateCollection(async (page) => {
      signal?.throwIfAborted();
      const response = await send<NativeSelection<T, F>[]>(
        "GET",
        path,
        { ...params, page, offset: undefined, per_page: window.perPage },
        undefined,
        options,
      );
      return toListResult(response);
    }, window.page);
    for await (const item of pages) {
      signal?.throwIfAborted();
      if (skip > 0) {
        skip--;
        continue;
      }
      yield item;
      if (++count >= maxItems) return;
    }
  }
  return {
    iterate,
    async all<const F extends Q = Q>(query?: F, options?: NativePageOptions) {
      const result: NativeSelection<T, F>[] = [];
      for await (const item of iterate(query, options)) result.push(item);
      return result;
    },
  };
}
