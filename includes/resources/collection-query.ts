import { checkQueryKeys, checkPagination, type CollectionArgs } from "../shared/query.js";
import { assertUniquePositiveIds } from "../shared/validation.js";
import { contextQuery } from "../controllers/internal.js";

/** 用户和修订集合共用的分页与排序条件，具体排序字段由各资源限定。 */
export interface OrderedQuery extends CollectionArgs {
  /** 从零开始跳过的记录数，不能与 page 同时指定。 */
  offset?: number;
  /** 排序方向，省略时沿用站点默认值。 */
  order?: "asc" | "desc";
  /** 将结果限定到这些不重复的正整数编号。 */
  include?: number[];
  /** 从结果中排除这些不重复的正整数编号。 */
  exclude?: number[];
}

/** 各集合独立声明排序值和额外筛选项，避免未支持的条件被静默忽略。 */
export function checkOrderedQuery(
  args: OrderedQuery & { /** 取值范围由调用方传入的 orders 决定。 */ orderBy?: string },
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
