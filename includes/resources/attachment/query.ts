import type { PostQueryArgs } from "../../models/post-query.js";
import { checkQueryKeys } from "../../shared/query.js";
import type { MediaQuery } from "./types.js";
/** 将文章筛选参数转换为附件控制器支持的集合参数，拒绝无法表达的条件。 */
export function attachmentQuery(args: PostQueryArgs): MediaQuery {
  checkQueryKeys(args, [
    "type",
    "page",
    "perPage",
    "offset",
    "search",
    "parent",
    "mimeType",
    "status",
    "include",
    "exclude",
    "after",
    "before",
    "order",
    "orderBy",
    "context",
  ]);
  const status = Array.isArray(args.status) ? args.status[0] : args.status;
  if (
    (Array.isArray(args.status) && args.status.length !== 1) ||
    (status !== undefined && status !== "inherit" && status !== "private" && status !== "trash")
  )
    throw new TypeError("Invalid attachment status.");
  const order = args.order?.toLowerCase();
  if (order !== undefined && order !== "asc" && order !== "desc") throw new TypeError("Invalid attachment order.");
  const orderBy = args.orderBy;
  if (
    orderBy !== undefined &&
    orderBy !== "date" &&
    orderBy !== "modified" &&
    orderBy !== "id" &&
    orderBy !== "title" &&
    orderBy !== "include"
  )
    throw new TypeError("Invalid attachment orderBy.");
  const mimes = [args.mimeType ?? []].flat();
  if (
    args.mimeType !== undefined &&
    (!mimes.length || mimes.some((value) => typeof value !== "string" || !value.trim()))
  )
    throw new TypeError("Invalid attachment MIME type.");
  const kinds = mimes.filter((value) => !value.includes("/"));
  const types = mimes.filter((value) => value.includes("/"));
  return {
    /** 页码与每页数量沿用文章查询的分页窗口。 */
    page: args.page,
    /** 每页附件数。 */
    perPage: args.perPage,
    /** 跳过的附件数。 */
    offset: args.offset,
    /** 关键词。 */
    search: args.search,
    /** 关联的文章编号，零表示未关联。 */
    parent: args.parent,
    /** 媒体大类，如 image。 */
    mediaType: kinds.length ? kinds : undefined,
    /** 完整 MIME 类型，如 image/png。 */
    mimeType: types.length ? types : undefined,
    /** 限定的附件编号。 */
    include: args.include,
    /** 排除的附件编号。 */
    exclude: args.exclude,
    /** 上传时间下限。 */
    after: args.after,
    /** 上传时间上限。 */
    before: args.before,
    /** 原文或展示上下文。 */
    context: args.context,
    /** 附件发布状态。 */
    status,
    /** 排序方向。 */
    order,
    /** 排序字段。 */
    orderBy,
  };
}
