import type { DeletionReceipt, DeleteResult } from "./types.js";
import type { QueryParameters, RestRequester } from "../../client/index.js";
import { isJsonObject, compactObject } from "../shared/objects.js";
import { assertPerPage, assertPositiveId } from "../shared/validation.js";
import { toListResult } from "./response.js";

/** 通用读取上下文，编辑模式由站点校验权限。 */
export type ReadContext = "view" | "edit";

/** 可分页集合的公共参数。 */
export interface CollectionArgs {
  /** 页码从一开始。 */
  page?: number;
  /** 每页条数，最多一百。 */
  per_page?: number;
  /** 搜索关键词。 */
  search?: string;
  /** 读取上下文。 */
  context?: ReadContext;
}

/** 验证只允许单段键名的站点资源标识。 */
export function slug(value: string): string {
  if (typeof value !== "string" || !/^[\w-]+$/.test(value)) throw new TypeError("Invalid resource slug.");
  return value;
}

/** 验证编辑上下文，避免拼写错误导致意外回退。 */
export function contextQuery(context?: ReadContext) {
  if (context !== undefined && context !== "edit" && context !== "view") throw new TypeError("Invalid context.");
  return { context };
}

/** 拒绝未知参数并删除未指定的字段，明确保留零值和空数组。 */
export function checkedFields<T extends object>(input: T, allowed: readonly string[]) {
  if (!isJsonObject(input)) throw new TypeError("Expected an object.");
  for (const key of Object.keys(input)) if (!allowed.includes(key)) throw new TypeError("Unsupported field: " + key);
  return compactObject({ ...input }) as Partial<T>;
}

/** 校验永久删除的确认标志和快照，数字编号资源还须匹配操作目标。 */
export function deletionReceipt<T extends object>(data: unknown, id?: number): DeletionReceipt<T> {
  if (
    !isJsonObject(data) ||
    data.deleted !== true ||
    !isJsonObject(data.previous) ||
    (id !== undefined && data.previous.id !== id)
  )
    throw new Error("Deletion not confirmed.");
  return data as unknown as DeletionReceipt<T>;
}

/** 根据请求意图区分回收与永久删除，拒绝将异常响应当作成功。 */
export function deletionResult<T extends object>(data: unknown, id: number, force: boolean): DeleteResult<T> {
  if (force) return deletionReceipt<T>(data, id);
  if (!isJsonObject(data) || data.id !== id || data.deleted !== undefined)
    throw new Error("Unexpected trash response.");
  return data as T & { /** 回收时没有永久删除标志。 */ deleted?: never };
}

/** 统一处理核心控制器的对象、数组、键值表、分页和永久删除响应。 */
export function endpoints(client: RestRequester) {
  /** 获取单个对象，写入时拒绝空载荷。 */
  async function object<T extends object>(path: string, query?: QueryParameters, body?: object): Promise<T> {
    if (body && !Object.keys(body).length) throw new TypeError("Empty update.");
    const { data } = await client.request<T>({ path: "wp/v2/" + path, method: body ? "POST" : "GET", query, body });
    if (!isJsonObject(data)) throw new TypeError("Expected a REST object.");
    return data;
  }

  /** 插件与主题列表没有常规分页协议。 */
  async function list<T>(path: string, query: QueryParameters): Promise<T[]> {
    const { data } = await client.request<T[]>({ path: "wp/v2/" + path, method: "GET", query });
    if (!Array.isArray(data) || !data.every(isJsonObject)) throw new TypeError("Expected a REST list.");
    return data;
  }

  /** PHP 在键值表为空时会序列化为空数组。 */
  async function map<T>(path: string, query: QueryParameters): Promise<Record<string, T>> {
    const { data } = await client.request<Record<string, T>>({ path: "wp/v2/" + path, method: "GET", query });
    if (Array.isArray(data) && !data.length) return {};
    if (!isJsonObject(data) || !Object.values(data).every(isJsonObject)) throw new TypeError("Expected a REST map.");
    return data;
  }

  /** 读取显示分页头的集合。 */
  async function page<T>(path: string, query: CollectionArgs & QueryParameters) {
    if (query.page !== undefined) assertPositiveId(query.page, "Page");
    assertPerPage(query.per_page);
    contextQuery(query.context);
    if (query.search !== undefined && typeof query.search !== "string") throw new TypeError("Invalid search.");
    return toListResult(await client.request<T[]>({ path: "wp/v2/" + path, method: "GET", query }));
  }

  /** 仅在调用方明确确认后提交永久删除，并校验核心返回的删除凭据。 */
  async function remove<T extends object>(path: string, confirm: true, query?: QueryParameters, expectedId?: number) {
    if (confirm !== true) throw new TypeError("Explicit permanent deletion confirmation required.");
    const { data } = await client.request({ path: "wp/v2/" + path, method: "DELETE", query });
    return deletionReceipt<T>(data, expectedId);
  }
  return { object, list, map, page, remove };
}
