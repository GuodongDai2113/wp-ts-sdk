import { checkQueryKeys, checkPagination, type CollectionArgs } from "../shared/query.js";
import { assertUniquePositiveIds } from "../shared/validation.js";
import { contextQuery } from "../controllers/internal.js";

export interface OrderedQuery extends CollectionArgs {
  offset?: number;
  order?: "asc" | "desc";
  include?: number[];
  exclude?: number[];
}

/** 各集合独立声明排序值和额外筛选项，避免未支持的条件被静默忽略。 */
export function checkOrderedQuery(
  args: OrderedQuery & { orderBy?: string },
  orders: readonly string[],
  extra: string[] = [],
) {
  checkQueryKeys(args, [
    "page",
    "perPage",
    "offset",
    "search",
    "context",
    "order",
    "orderBy",
    "include",
    "exclude",
    ...extra,
  ]);
  checkPagination(args.perPage, args.page, args.offset);
  contextQuery(args.context);
  assertUniquePositiveIds(args.include, "include");
  assertUniquePositiveIds(args.exclude, "exclude");
  if (args.order !== undefined && args.order !== "asc" && args.order !== "desc") throw new TypeError("Invalid order.");
  if (args.orderBy !== undefined && !orders.includes(args.orderBy)) throw new TypeError("Invalid orderBy.");
  if (args.search !== undefined && typeof args.search !== "string") throw new TypeError("Invalid search.");
}
