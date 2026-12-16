import type { CollectionArgs } from "../../shared/query.js";
import type { TaxQueryArgs } from "../../shared/taxonomy-query.js";
import type { postOrderFields, termOrderFields } from "../../shared/order.js";
import type { PostTarget, ResourceTarget, TermTarget, Without } from "./resource.js";

/** 控制器共用的筛选和分页参数。 */
interface CommonListInput extends CollectionArgs {
  /** 按单个或多个固定链接别名匹配。 */
  slug?: string | string[];
  /** 排序方向。 */
  order?: "asc" | "desc";
  /** 要排除的文章编号。 */
  exclude?: number[];
  /** 可选资源 id 白名单。 */
  include?: number[];
  /** 层级资源父级筛选；0 表示仅返回顶级术语。 */
  parent?: number;
  /** REST 接口需要返回的字段，以逗号分隔。 */
  fields?: string;
  /** 跳过的记录数，与页码互斥。 */
  offset?: number;
}
/** 分类项专用筛选。 */
interface TermFilters {
  /** 只查询与指定文章关联的分类项。 */
  post?: number;
  /** taxonomy 查询是否隐藏没有关联对象的空术语。 */
  hideEmpty?: boolean;
}
/** 文章专用筛选。 */
export interface PostExclusiveFields {
  /** 仅筛选普通文章的置顶状态。 */
  sticky?: boolean;
  /** 禁止将置顶文章提前显示。 */
  ignoreSticky?: boolean;
  /** 根据页面排序值筛选。 */
  menuOrder?: number;
  /** 文章作者编号。 */
  author?: number | number[];
  /** 排除指定作者的文章。 */
  authorExclude?: number[];
  /** 排除指定父级的子页面。 */
  parentExclude?: number[];
  /** 文章修改时间下限。 */
  modifiedAfter?: string;
  /** 文章修改时间上限。 */
  modifiedBefore?: string;
  /** 以分类法原生标识筛选文章。 */
  taxonomies?: Record<string, number[]>;
  /** 按分类编号筛选文章。 */
  categories?: number[];
  /** 按标签编号筛选文章。 */
  tags?: number[];
  /** 仅返回此时间之后发布的文章。 */
  after?: string;
  /** 仅返回此时间之前发布的文章。 */
  before?: string;
  /** 单个或多个资源状态。 */
  status?: string | string[];

  /** 排除指定分类目录。 */
  categoriesExclude?: number[];
  /** 排除指定标签。 */
  tagsExclude?: number[];
  /** 组合已注册分类法的条件。 */
  taxQuery?: TaxQueryArgs;
}
/** 文章集合支持的目标和排序条件。 */
export interface PostListInput extends CommonListInput, PostExclusiveFields, Without<TermFilters> {
  /** 关联的文章类型。 */
  target: PostTarget;
  /** 文章排序字段。 */
  orderBy?: (typeof postOrderFields)[number];
}
/** 分类项集合支持的目标和排序条件。 */
export interface TermListInput extends CommonListInput, TermFilters, Without<PostExclusiveFields> {
  /** 关联的分类法。 */
  target: TermTarget;
  /** 分类项排序字段。 */
  orderBy?: (typeof termOrderFields)[number];
}
/** 目标与查询参数必须匹配。 */
export type ResourceListInput = PostListInput | TermListInput;

/** 单个资源读取输入。 */
export interface GetInput extends Pick<CollectionArgs, "context"> {
  /** REST 接口需要返回的字段，以逗号分隔。 */
  fields?: string;
  /** 要读取的判别资源目标。 */
  target: ResourceTarget;
  /** 要读取的正安全整数资源 id。 */
  id: number;
}
