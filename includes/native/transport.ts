import { validateNative } from "./validation.js";
import type { RestRequester, RestRequest, QueryParameters } from "../../client/index.js";
import { isPlainObject } from "../shared/objects.js";

/** 原生资源保留服务端键名和插件附加字段，字段裁剪后任意属性均可缺省。 */
export interface NativeRecord extends Record<string, unknown> {
  /** 资源编号或主题模板等字符串标识。 */
  id?: number | string;
  /** 资源别名。 */
  slug?: string;
  /** 对外显示的名称。 */
  name?: string;
  /** 服务端返回的状态。 */
  status?: string;
  /** 当前身份可见的元数据。 */
  meta?: Record<string, unknown>;
  /** 关联资源链接，按关系名分组。 */
  _links?: Record<string, unknown[]>;
  /** 嵌入的资源，按关系名分组。 */
  _embedded?: Record<string, unknown[]>;
}

/** 原生查询支持 PHP 的多层数组和对象。 */
export type NativeValue =
  string | number | boolean | null | undefined | readonly NativeValue[] | { readonly [key: string]: NativeValue };
/** 使用原生字段名的查询参数。 */
export interface NativeQuery {
  /** 允许端点专用过滤条件以及站点扩展参数。 */
  readonly [key: string]: NativeValue;
  /** 页码从一开始。 */
  page?: number;
  /** 每页数量。 */
  per_page?: number;
  /** 关键字搜索。 */
  search?: string;
  /** 跳过的记录数。 */
  offset?: number;
  /** 排序方向。 */
  order?: "asc" | "desc";
  /** 由对应端点定义的排序字段。 */
  orderby?: string;
  /** 只有明确请求永久删除时才传入真值。 */
  force?: boolean;
  /** 读取上下文。 */
  context?: "edit" | "view" | "embed";
  /** 限定返回字段，支持嵌套路径。 */
  _fields?: string | readonly string[];
  /** 指定关联关系，传入真值时加载所有可嵌入资源。 */
  _embed?: boolean | 1 | string | readonly string[];
}
/** 每次调用可传入的网络选项，不能通过选项覆盖目标路由或请求方法。 */
export type NativeOptions = Pick<
  RestRequest,
  "totalTimeoutMs" | "headers" | "signal" | "timeoutMs" | "authenticated" | "maxResponseBytes" | "retryAttempts"
>;
/** 写入时保留站点扩展字段及多部分表单。 */
export type NativeBody = Record<string, unknown> | FormData;
/** 仅允许正整数编号，避免失效编号改变资源目标。 */
export function numeric(id: number) {
  if (!Number.isSafeInteger(id) || id < 1) throw new TypeError("Expected a positive resource ID.");
  return String(id);
}
/** 编码单个资源标识，不允许注入其他路径段。 */
export function segment(value: string) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value === "." ||
    value === ".." ||
    /[\\/?#]/u.test(value) ||
    Array.from(value).some((c) => c.charCodeAt(0) < 32)
  )
    throw new TypeError("Invalid resource identifier.");
  return encodeURIComponent(value);
}
/** 按段编码插件、主题及命名空间等可包含斜杠的标识。 */
export function pathName(value: string) {
  return value.split("/").map(segment).join("/");
}
/** 校验需要命名空间的两段式标识。 */
export function qualified(value: string) {
  if (value.split("/").length !== 2) throw new TypeError("Expected namespace/name.");
  return pathName(value);
}
/** 保留主题和模板之间的双斜杠。 */
export function templateId(value: string) {
  const pair = value.split("//");
  if (pair.length !== 2) throw new TypeError("Expected theme//slug.");
  return pathName(pair[0]) + "//" + segment(pair[1]);
}
/** 将嵌套参数转换为 PHP 方括号键，避免对象被转换成字符串。 */
export function nativeQuery(query: NativeQuery = {}): QueryParameters {
  const out: Record<string, string | number | boolean> = Object.create(null);
  /** 递归展开参数并拒绝会改变键层次的字段名。 */
  function append(key: string, value: NativeValue, depth: number) {
    if (value == null) return;
    if (depth > 32) throw new TypeError("Query nesting is too deep.");
    if (Array.isArray(value)) value.forEach((item, i) => append(key + "[" + i + "]", item, depth + 1));
    else if (typeof value === "object") {
      if (!isPlainObject(value)) throw new TypeError("Invalid query object.");
      for (const [name, item] of Object.entries(value)) {
        if (!name || /[[\]]/.test(name)) throw new TypeError("Invalid query key.");
        append(key + "[" + name + "]", item, depth + 1);
      }
    } else out[key] = value;
  }
  for (const [key, value] of Object.entries(query)) {
    if (!key || /[[\]]/.test(key)) throw new TypeError("Invalid query key.");
    if (key === "_embed" && value === false) continue;
    if ((key === "_fields" || key === "_embed") && Array.isArray(value)) {
      if (value.length) append(key, value.join(","), 0);
    } else append(key, key === "_embed" && value === true ? 1 : value, 0);
  }
  return out;
}
/** 创建绑定到单一站点的请求函数，所有响应均保留状态、分页与响应头。 */
export function nativeTransport(client: RestRequester) {
  return function send<T = NativeRecord>(
    method: RestRequest["method"],
    path: string,
    query?: NativeQuery,
    body?: object,
    options?: NativeOptions,
    responseType?: RestRequest["responseType"],
  ) {
    validateNative(method, path, query, body);
    const { totalTimeoutMs, signal, headers, authenticated, timeoutMs, maxResponseBytes, retryAttempts } =
      options ?? {};
    return client.request<T>({
      method,
      path,
      query: nativeQuery(query),
      body,
      totalTimeoutMs,
      signal,
      headers,
      authenticated,
      timeoutMs,
      maxResponseBytes,
      retryAttempts,
      responseType,
    });
  };
}
/** 所有原生资源共享的请求函数类型。 */
export type NativeSend = ReturnType<typeof nativeTransport>;
