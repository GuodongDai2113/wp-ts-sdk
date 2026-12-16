import { isPlainObject } from "./objects.js";
import { assertPerPage, assertOptionalNonNegativeId, assertPositiveId } from "./validation.js";

/** 拒绝 REST 无法表达的筛选条件，避免忽略参数后扩大查询范围。 */
export function checkQueryKeys(args: object, keys: readonly string[]) {
  if (!isPlainObject(args)) throw new TypeError("Expected plain query fields.");
  for (const key of Object.keys(args)) if (!keys.includes(key)) throw new TypeError("Unsupported query." + key);
}

/** 一个查询只允许指定一个集合，缺省时使用默认标识。 */
export function singleCollection(value: string | undefined, fallback: string): string {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !value.trim()) throw new TypeError("Expected a single REST collection.");
  return value;
}

/** 校验 REST 集合的分页范围，禁止将无效输入自动转换成另一页。 */
export function checkPagination(size?: number, page?: number, offset?: number) {
  assertPerPage(size);
  if (page !== undefined) assertPositiveId(page, "Page");
  assertOptionalNonNegativeId(offset, "Offset");
  if (page !== undefined && offset !== undefined) throw new TypeError("Choose page or offset.");
}

/** 从唯一的写入对象中读取目标标识。 */
export function resourceIdentifier(field: unknown, defaultType: string) {
  if (field === undefined) return defaultType;
  if (typeof field !== "string" || !field) throw new TypeError("Invalid resource type.");
  return field;
}

/** 通用读取上下文，编辑模式由站点校验权限。 */
export type ReadContext = "view" | "edit";

/** 可分页集合的公共参数。 */
export interface CollectionArgs {
  /** 页码从一开始。 */
  page?: number;
  /** 每页条数，最多一百。 */
  perPage?: number;
  /** 搜索关键词。 */
  search?: string;
  /** 读取上下文。 */
  context?: ReadContext;
}
