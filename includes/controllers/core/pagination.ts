import { checkPagination } from "../../shared/query.js";
import { assertPositiveId } from "../../shared/validation.js";
import type { ListResult } from "./response.js";

/** 遍历上限只随服务端报告的总页数或总条数缩小，避免集合增长导致遍历无法结束。权限过滤可能产生空页，因此偏移量按请求窗口推进。 */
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
      if (windowSize >= last - offset) return;
      offset += windowSize;
    }
  }
}

/** 分页参数只描述调用方的起点和大小。 */
interface PageInput {
  /** 页码从一开始。 */
  page?: number;
  /** 从零开始的记录偏移量。 */
  offset?: number;
  /** 服务端读取窗口的大小。 */
  perPage?: number;
}

/** 按端点能力将偏移量转换为页码和首个窗口内需要跳过的记录数。 */
export function preparePagination(input: PageInput, pageOnly = false) {
  checkPagination(input.perPage, input.page, input.offset);
  // 层级分类法只接受页码。偏移模式显式发送窗口大小，保证计算和服务端一致。
  const size = input.perPage ?? 10;
  let { page, offset } = input;
  let skip = 0;
  if (pageOnly && offset !== undefined) {
    page = Math.floor(offset / size) + 1;
    assertPositiveId(page, "Page");
    skip = offset % size;
    offset = undefined;
  }
  return { page, offset, skip, size, perPage: input.offset === undefined ? input.perPage : size };
}

/** 仅当请求跨越两个服务端窗口时再读取下一页，保留首次响应的总数。 */
export async function readPage<T>(
  window: ReturnType<typeof preparePagination>,
  read: (page?: number) => Promise<ListResult<T>>,
) {
  const { page, skip } = window;
  const first = await read(page);
  if (!skip || page === undefined) return first;
  const items = first.items.slice(skip);
  if (page < first.pagination.totalPages) {
    const next = await read(page + 1);
    items.push(...next.items.slice(0, skip));
  }
  return { items, pagination: first.pagination };
}
