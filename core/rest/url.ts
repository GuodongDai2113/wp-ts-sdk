import { DEFAULT_API_ROOT } from "../config/index.js";
import type { QueryParameters, QueryPrimitive } from "../contracts/request.js";

/** 将单个查询参数值追加到 URLSearchParams。 */
function appendQueryValue(parameters: URLSearchParams, key: string, value: QueryPrimitive): void {
  if (value === undefined || value === null) return;
  parameters.append(key, String(value));
}

/** 将查询参数序列化为查询字符串；数组使用 PHP 方括号语法，避免 WordPress 只接收最后一项。 */
export function serializeQuery(query?: QueryParameters): string {
  if (!query) return "";

  const parameters = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) {
      for (const item of value) appendQueryValue(parameters, key.endsWith("[]") ? key : `${key}[]`, item);
    } else {
      appendQueryValue(parameters, key, value as QueryPrimitive);
    }
  }
  return parameters.toString();
}

/** 规范化站点根地址并拒绝 URL 内嵌凭据与非 HTTP 协议。 */
export function normalizeBaseUrl(baseUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new TypeError("Invalid WordPress base URL.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new TypeError("WordPress base URL must use http or https.");
  }
  if (parsed.username || parsed.password) {
    throw new TypeError("WordPress base URL must not contain credentials.");
  }
  if (/[?#]/.test(parsed.href)) {
    throw new TypeError("WordPress base URL must not include a query string or fragment.");
  }
  parsed.pathname = parsed.pathname.replace(/\/+$/, "");
  return parsed.toString().replace(/\/$/, "");
}

/** 站点使用的固定链接模式及 REST 前缀。 */
export interface RestRouteOptions {
  /** 默认使用美化链接，index 模式保留 index.php，query 模式使用 rest_route。 */
  mode?: "pretty" | "index" | "query";
  /** 自定义 REST 路径前缀，默认为 wp-json，查询模式不使用前缀。 */
  prefix?: string;
}

/** 检查站点路由配置并保存独立副本，避免请求期间发生改变。 */
export function normalizeRoute(options: RestRouteOptions = {}): Readonly<RestRouteOptions> {
  const mode = options.mode ?? "pretty";
  if (!["pretty", "index", "query"].includes(mode)) throw new TypeError("Invalid REST route mode.");
  if (mode === "query") {
    if (options.prefix !== undefined) throw new TypeError("Query routes cannot use a prefix.");
    return Object.freeze({ mode });
  }
  const prefix = normalizeRestPath(options.prefix ?? DEFAULT_API_ROOT).replace(/\/+$/, "");
  if (!prefix) throw new TypeError("Empty REST prefix.");
  return Object.freeze({ mode, prefix });
}

/** 按 PHP 对参数名的转换规则检查会改变路由、请求方法、身份或响应格式的保留参数。 */
export function assertQuery(query?: QueryParameters, anonymous = false): void {
  for (const key of Object.keys(query ?? {})) {
    const name = key
      .split(/[[\x00]/, 1)[0]
      .replace(/^ +/, "")
      .replace(/[ .]/g, "_");
    if (["_method", "rest_route", "_envelope", "_jsonp"].includes(name) || (anonymous && name === "_wpnonce")) {
      throw new TypeError("Reserved WordPress query parameter: " + name);
    }
  }
}

/** 将站点地址、路由模式、资源路径和查询参数组合成完整 URL。 */
export function buildRequestUrl(
  baseUrl: string,
  path: string,
  query: QueryParameters | undefined,
  route: RestRouteOptions,
): string {
  const normalizedPath = normalizeRestPath(path);
  const base = normalizeBaseUrl(baseUrl);
  const index = base.endsWith("/index.php") ? base : base + "/index.php";
  const params = new URLSearchParams(serializeQuery(query));
  if (route.mode === "query") {
    params.set("rest_route", "/" + decodeURIComponent(normalizedPath));
    return index + "?" + params;
  }
  const url = new URL((route.mode === "index" ? index : base) + "/" + route.prefix + "/" + normalizedPath);
  url.search = params.toString();
  return url.toString();
}

/** 对异常上下文移除查询、片段和内嵌凭据，兼容相对重定向地址。 */
export function redactUrl(value: string): string {
  try {
    const url = new URL(value);
    return url.origin + url.pathname;
  } catch {
    return value.split(/[?#]/, 1)[0].replace(/^\/\/[^/]*@/, "//");
  }
}

/** 校验相对 REST 路径，拒绝绝对地址、查询串和能够逃逸 API 根目录的路径段。 */
export function normalizeRestPath(path: string): string {
  const trimmed = path.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) || trimmed.startsWith("//") || /[?#\\\u0000-\u0020]/.test(trimmed)) {
    throw new TypeError("Request must use a relative path and separate query parameters.");
  }
  const normalized = trimmed.replace(/^\//, "");
  for (const segment of normalized.split("/")) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      throw new TypeError("Request path contains invalid percent encoding.");
    }
    if (decoded === "." || decoded === ".." || /[/\\?#\u0000-\u001f]/.test(decoded) || /%[0-9a-f]{2}/i.test(decoded)) {
      throw new TypeError("Request path must remain inside the REST API root.");
    }
  }
  return normalized;
}
