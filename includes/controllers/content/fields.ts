import { collectionKeys } from "../core/codec.js";

/** 公共查询字段。 */
export const commonFields = {
  ...collectionKeys,
  /** 请求原文或公开展示内容。 */
  context: "context",
  /** 按单个或多个固定链接别名匹配。 */
  slug: "slug",
  /** 排序方向。 */
  order: "order",
  /** 要排除的文章编号。 */
  exclude: "exclude",
  /** 可选全文搜索文本。 */
  search: "search",
  /** 可选资源 id 白名单。 */
  include: "include",
  /** 层级资源父级筛选；0 表示仅返回顶级术语。 */
  parent: "parent",
  /** 当前查询页码。 */
  page: "page",
  /** 跳过的记录数，与页码互斥。 */
  offset: "offset",
} as const;
