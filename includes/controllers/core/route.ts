import { protectRoute } from "../../shared/route-fields.js";
import type { RestRequester, RestRequest } from "../../../client/index.js";

/** 接口相对站点 REST 根目录的定位和允许的请求方法。 */
export interface RouteDefinition {
  /** 接口命名空间，默认使用核心的 wp/v2。 */
  namespace?: string;
  /** 资源集合的基础路径，不带命名空间。 */
  route: string;
  /** 端点显式允许的请求方法，省略时只允许读取。 */
  methods?: readonly ("GET" | "POST" | "DELETE")[];
}

/** 校验相对路径的每一段，禁止空路径段、上级路径和编码后的分隔符。 */
function checkPath(path: string) {
  if (typeof path !== "string") throw new TypeError("Invalid controller path.");
  for (const segment of path.split("/")) {
    const value = decodeURIComponent(segment);
    if (
      !value.trim() ||
      value === "." ||
      value === ".." ||
      /[\\/?#%]/.test(value) ||
      Array.from(value).some((char) => char.charCodeAt(0) < 32)
    )
      throw new TypeError("Invalid controller path.");
  }
}

/** 将接口绑定到当前站点，只允许访问其声明的集合与子路径。 */
export function bindRoute(client: RestRequester, { namespace = "wp/v2", route, methods = ["GET"] }: RouteDefinition) {
  checkPath(namespace);
  checkPath(route);
  const base = namespace + "/" + route;
  const allowed = new Set<RestRequest["method"]>(methods);
  /** 生成最终路径并委托客户端处理认证、传输及重试策略。 */
  return function send<T>(options: Omit<RestRequest, "path">, suffix = "") {
    if (!allowed.has(options.method)) throw new TypeError("Unsupported controller method: " + options.method);
    if (suffix !== "") checkPath(suffix);
    const path = suffix === "" ? base : base + "/" + suffix;
    protectRoute(path, options.query, options.body);
    return client.request<T>({ ...options, path });
  };
}
