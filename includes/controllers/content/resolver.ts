import type {
  ResourceSource,
  ResourceType,
  PostTarget,
  TermTarget,
  ResourceTarget,
  ResourceConfig,
} from "../contracts/resource.js";
import { validateResourceFields } from "./taxonomy.js";

/** 构造文章操作目标，由实际执行请求的入口按当前注册表校验。 */
export function postTarget(postType: string): PostTarget {
  return { type: "post", postType };
}

/** 构造分类项目标，使同一请求只需解析一次注册信息。 */
export function termTarget(taxonomy: string): TermTarget {
  return { type: "taxonomy", taxonomy };
}

/** 读取目标对应的原生标识。 */
function resourceName(target: ResourceTarget) {
  return target.type === "post" ? target.postType : target.taxonomy;
}

/** 仅检查资源层返回的相关路由，避免无关插件影响当前端点。 */
function checkedRoutes(source: ResourceSource, selection?: Parameters<ResourceSource["routes"]>[0]) {
  const configs = source.routes(selection);
  const routes = new Set(
    source.reserved.map((route) => (route.includes("/") ? route : "wp/v2/" + route).toLowerCase()),
  );
  for (const config of configs) {
    if (!/^[A-Za-z0-9_-]+$/.test(config.route)) throw new TypeError("Invalid REST route: " + config.route);
    const namespace = config.namespace ?? "wp/v2";
    if (!namespace.split("/").every((segment) => /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(segment)))
      throw new TypeError("Invalid REST namespace: " + namespace);
    const route = (namespace + "/" + config.route).toLowerCase();
    if (routes.has(route)) throw new Error("Duplicate REST route: " + route);
    routes.add(route);
    validateResourceFields(config);
  }
  return configs;
}

/** 按类型和原生标识定位唯一的公开路由。 */
function lookup(source: ResourceSource, type: ResourceType, identifier: unknown) {
  if (typeof identifier === "string" && (type === "post" || type === "taxonomy")) {
    const match = checkedRoutes(source, { type, slug: identifier }).find(
      (config) => config.type === type && config.slug === identifier,
    );
    if (match) return match;
  }
  throw new TypeError("Unknown " + (type === "post" ? "postType" : "taxonomy") + ": " + String(identifier));
}

/** 为站点注册表创建目标解析函数。 */
export function createResourceResolver(source: ResourceSource) {
  /** 按文章类型创建目标，保留具体类型以便约束写入字段。 */
  function resolve(type: "post", identifier: unknown): PostTarget;
  /** 按分类法创建目标，保留分类项字段约束。 */
  function resolve(type: "taxonomy", identifier: unknown): TermTarget;
  /** 接受调用时才能确定的资源类型。 */
  function resolve(type: ResourceType, identifier: unknown): ResourceTarget;
  /** 校验端点后构造不可修改的原生目标。 */
  function resolve(type: ResourceType, identifier: unknown): ResourceTarget {
    const { slug } = lookup(source, type, identifier);
    const target: ResourceTarget = type === "post" ? postTarget(slug) : termTarget(slug);
    return Object.freeze(target);
  }
  return resolve;
}

/** 仅按调用方指定的注册表读取资源配置，目标自身不携带站点信息。 */
export function getResourceTargetConfig(target: ResourceTarget, source: ResourceSource): ResourceConfig {
  if (typeof target !== "object" || target === null) throw new Error("Resource target must be an object.");
  if (target.type !== "post" && target.type !== "taxonomy") throw new TypeError("Invalid resource type.");
  return lookup(source, target.type, resourceName(target));
}

/** 枚举站点公开的文章类型与分类法。 */
export function getRestResources(source: ResourceSource) {
  return checkedRoutes(source);
}
