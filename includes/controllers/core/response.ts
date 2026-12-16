import type { RestResponse } from "../../../client/index.js";
import { isObject } from "../../shared/objects.js";

/** WordPress 永久删除成功时返回的凭据，保留删除前的资源。 */
export interface DeletionReceipt<T> {
  /** 核心控制器确认记录已永久删除。 */
  deleted: true;
  /** 删除之前的资源快照。 */
  previous: T;
}

/** 回收时返回实体，永久删除时可用 deleted 字段识别删除凭据。 */
export type DeleteResult<T> = (T & { /** 回收响应不包含永久删除标志。 */ deleted?: never }) | DeletionReceipt<T>;

/** WordPress 分页响应头中的统计信息。 */
export interface Pagination {
  /** 当前筛选条件下的总记录数。 */
  total: number;
  /** 当前筛选条件下的总页数。 */
  totalPages: number;
}

/** 单页 REST 记录与分页统计。 */
export interface ListResult<T = unknown> {
  /** 本页实体数组。 */
  items: T[];
  /** 已验证的分页元数据。 */
  pagination: Pagination;
}

/** 将分页 REST 响应转换为单页结果；缺失分页头时拒绝伪造统计结果。 */
export function toListResult<T>(response: RestResponse<T[]>): ListResult<T> {
  if (!Array.isArray(response.data)) throw new TypeError("Expected an array in the WordPress list response.");
  const { total, totalPages } = response.pagination ?? {};
  if (total === undefined || totalPages === undefined) {
    throw new Error("WordPress list response is missing pagination headers.");
  }
  if (!Number.isSafeInteger(total) || total < 0 || !Number.isSafeInteger(totalPages) || totalPages < 0)
    throw new TypeError("Invalid pagination totals.");
  return { items: response.data, pagination: { total, totalPages } };
}

/** 校验永久删除的确认标志和快照，数字编号资源还须匹配操作目标。 */
export function deletionReceipt<T extends object>(data: unknown, id?: number): DeletionReceipt<T> {
  if (
    !isObject(data) ||
    data.deleted !== true ||
    !isObject(data.previous) ||
    (id !== undefined && data.previous.id !== id)
  )
    throw new Error("Deletion not confirmed.");
  return data as unknown as DeletionReceipt<T>;
}

/** 根据请求意图区分回收与永久删除，拒绝将异常响应当作成功。 */
export function deletionResult<T extends object>(data: unknown, id: number, force: boolean): DeleteResult<T> {
  if (force) return deletionReceipt<T>(data, id);
  if (!isObject(data) || data.id !== id || data.deleted !== undefined) throw new Error("Unexpected trash response.");
  return data as T & { /** 回收时没有永久删除标志。 */ deleted?: never };
}
