import type { CollectionArgs } from "../shared/query.js";
import type { postOrderFields } from "../shared/order.js";
import { checkQueryKeys, checkPagination, singleCollection } from "../shared/query.js";
import { TaxQuery, type TaxQueryArgs } from "./tax-query.js";

/** 单个 REST 文章集合支持的查询条件。 */
export interface PostQueryArgs extends CollectionArgs {
  /** 作者编号或编号列表。 */
  author?: number | number[];
  /** 排除的作者编号。 */
  authorExclude?: number[];
  /** 至少匹配一个的分类目录编号。 */
  categories?: number[];
  /** 排除的分类目录编号。 */
  categoriesExclude?: number[];
  /** 是否忽略置顶顺序。 */
  ignoreSticky?: boolean;
  /** 菜单顺序。 */
  menuOrder?: number;
  /** 跳过的文章数量。 */
  offset?: number;
  /** 默认排序方向。 */
  order?: "asc" | "desc";
  /** REST 排序字段。 */
  orderBy?: (typeof postOrderFields)[number];
  /** 限定文章编号。 */
  include?: number[];
  /** 排除文章编号。 */
  exclude?: number[];
  /** 限定文章别名。 */
  slug?: string | string[];
  /** 父级编号，零表示顶级。 */
  parent?: number;
  /** 排除的父级编号。 */
  parentExclude?: number[];
  /** 指定一个文章类型。 */
  type?: string;
  /** 附件专属的媒体大类或完整 MIME 类型，可指定多个。 */
  mimeType?: string | string[];
  /** 发布状态。 */
  status?: string | string[];
  /** 至少匹配一个的标签编号。 */
  tags?: number[];
  /** 排除的标签编号。 */
  tagsExclude?: number[];
  /** 复合分类条件。 */
  taxQuery?: TaxQueryArgs;
  /** 仅匹配置顶或非置顶文章。 */
  sticky?: boolean;
  /** 发布时间下限。 */
  after?: string;
  /** 发布时间上限。 */
  before?: string;
  /** 修改时间下限。 */
  modifiedAfter?: string;
  /** 修改时间上限。 */
  modifiedBefore?: string;
}

/** 允许传入文章查询的参数，直接构造模型时也拒绝无法映射的条件。 */
const keys = [
  "type",
  "perPage",
  "offset",
  "menuOrder",
  "ignoreSticky",
  "page",
  "search",
  "slug",
  "status",
  "mimeType",
  "author",
  "authorExclude",
  "include",
  "exclude",
  "parent",
  "parentExclude",
  "categories",
  "tags",
  "categoriesExclude",
  "tagsExclude",
  "taxQuery",
  "order",
  "orderBy",
  "context",
  "sticky",
  "after",
  "before",
  "modifiedAfter",
  "modifiedBefore",
] as const satisfies readonly (keyof PostQueryArgs)[];

/** 保存文章集合查询的独立快照和单层分类条件。 */
export class PostQuery {
  /** 调用方传入的原始查询条件。 */
  readonly query: PostQueryArgs;
  /** 使用默认文章类型后的查询条件。 */
  readonly params: PostQueryArgs & { /** 本次查询唯一的文章类型。 */ type: string };
  /** 已规范化的分类筛选条件。 */
  readonly taxQuery: TaxQuery;

  /** 隔离输入数据，搜索和普通列表默认使用同一个文章集合。 */
  constructor(args: PostQueryArgs = {}) {
    checkQueryKeys(args, keys);
    checkPagination(args.perPage, args.page, args.offset);
    this.query = structuredClone(args);
    this.params = { ...structuredClone(this.query), type: singleCollection(this.query.type, "post") };
    if (this.params.type !== "attachment" && args.mimeType !== undefined)
      throw new TypeError("mimeType requires attachment.");
    this.taxQuery = new TaxQuery(this.params.taxQuery);
  }
}
