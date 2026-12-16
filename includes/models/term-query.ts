import type { CollectionArgs } from "../shared/query.js";
import type { termOrderFields } from "../shared/order.js";
import { checkQueryKeys, checkPagination, singleCollection } from "../shared/query.js";

/** 单个 REST 分类项集合支持的查询条件。 */
export interface TermQueryArgs extends CollectionArgs {
  /** 指定一个分类法。 */
  taxonomy?: string;
  /** 仅查找关联指定文章的分类项。 */
  post?: number;
  /** REST 排序字段。 */
  orderBy?: (typeof termOrderFields)[number];
  /** 排序方向。 */
  order?: "asc" | "desc";
  /** 是否隐藏未关联对象的分类项。 */
  hideEmpty?: boolean;
  /** 指定分类项编号。 */
  include?: number[];
  /** 排除指定分类项编号。 */
  exclude?: number[];
  /** 跳过的结果数量。 */
  offset?: number;
  /** 精确匹配别名。 */
  slug?: string | string[];
  /** 直接父级编号，零表示顶级。 */
  parent?: number;
}

/** 允许传入分类项查询的参数，直接构造模型时也拒绝无法映射的条件。 */
const keys = [
  "taxonomy",
  "perPage",
  "page",
  "offset",
  "slug",
  "include",
  "exclude",
  "post",
  "search",
  "parent",
  "hideEmpty",
  "order",
  "orderBy",
  "context",
] as const satisfies readonly (keyof TermQueryArgs)[];

/** 保存分类项集合查询的规范化参数。 */
export class TermQuery {
  /** 仅补充实际发送的默认值，未指定的页码、数量和偏移量保持缺省。 */
  readonly params: ReturnType<typeof parseTermQuery>;

  /** 校验参数名称并隔离调用方传入的数组。 */
  constructor(args: TermQueryArgs = {}) {
    checkQueryKeys(args, keys);
    this.params = parseTermQuery(structuredClone(args));
  }
}

/** 将分类法和每页数量统一为适配器使用的格式，保留显式的零值和假值。 */
function parseTermQuery(args: TermQueryArgs) {
  const { perPage } = args;
  checkPagination(perPage, args.page, args.offset);
  return {
    ...args,
    /** 当前查询的分类法标识。 */
    taxonomy: singleCollection(args.taxonomy, "category"),
    /** 每页数量，未指定时由站点决定。 */
    perPage,
    /** 默认按名称排序。 */
    orderBy: args.orderBy ?? ("name" as const),
    /** 默认按升序排列。 */
    order: args.order ?? ("asc" as const),
    /** 默认隐藏没有关联文章的分类项。 */
    hideEmpty: args.hideEmpty ?? true,
  };
}
