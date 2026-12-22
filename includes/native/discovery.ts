import type { WordPressContext } from "../context.js";
import { pathName, type NativeOptions, type NativeQuery, type NativeRecord, type NativeSend } from "./transport.js";
import { createSiteApi, type RemoteType } from "../resources/site.js";
import { dedicatedRoutes } from "../resources/routes.js";
import { isPlainObject } from "../shared/objects.js";
/** REST 索引只描述端点参数，OPTIONS 可以额外返回资源字段架构。 */
export interface RestFieldSchema {
  type?: string | string[];
  description?: string;
  format?: string;
  required?: boolean | string[];
  readonly?: boolean;
  enum?: unknown[];
  default?: unknown;
  context?: string[];
  items?: RestFieldSchema;
  properties?: Record<string, RestFieldSchema>;
}
export interface RestRouteSchema {
  namespace?: string;
  methods?: string[];
  endpoints?: Array<{ methods: string[]; args: Record<string, RestFieldSchema> }>;
  schema?: RestFieldSchema & { title?: string };
}
/** REST 根索引和命名空间索引公开的发现信息。 */
export interface RestIndex extends NativeRecord {
  /** 已注册的命名空间。 */
  namespaces?: string[];
  /** 以原始路由模式为键的服务端定义。 */
  routes?: Record<string, RestRouteSchema>;
}
/** 过滤专用资源及不符合注册条件的类型，避免静默改写远程标识。 */
function available(type: RemoteType, kind: "post" | "taxonomy") {
  if (
    typeof type.restBase !== "string" ||
    typeof type.slug !== "string" ||
    (type.restNamespace !== undefined && typeof type.restNamespace !== "string") ||
    [type.types, type.taxonomies].some(
      (values) => values !== undefined && (!Array.isArray(values) || values.some((v) => typeof v !== "string")),
    ) ||
    !type.restBase ||
    !type.slug ||
    type.slug === "0" ||
    !/^[a-z0-9_-]+$/.test(type.slug) ||
    type.slug.length > (kind === "post" ? 20 : 32)
  )
    return false;
  if (!/^[\w.-]+$/.test(type.restBase) || /^\.{1,2}$/.test(type.restBase)) return false;
  if (
    type.restNamespace &&
    type.restNamespace.split("/").some((part) => !/^[-\w.]+$/.test(part) || part === "." || part === "..")
  )
    return false;
  return ![
    "wp_template",
    "wp_template_part",
    "wp_global_styles",
    "wp_navigation",
    "wp_block",
    "wp_font_family",
    "wp_font_face",
    "wp_pattern_category",
  ].includes(type.slug);
}
/** 只有显式发现时才修改当前实例的注册表，保留手动配置。 */
export function discovery(context: WordPressContext, send: NativeSend) {
  const site = createSiteApi(context);
  /** 读取站点路由索引。 */
  const index = (options?: NativeOptions) => send<RestIndex>("GET", "", undefined, undefined, options);
  return {
    index,
    /** 读取单个命名空间下的端点。 */
    namespace: (name: string, options?: NativeOptions) =>
      send<RestIndex>("GET", pathName(name), undefined, undefined, options),
    /** 获取指定实际路径的请求参数和响应架构。 */
    schema: (path: string, options?: NativeOptions) =>
      send<RestRouteSchema>("OPTIONS", path, undefined, undefined, options),
    /** 获取状态和响应头，不下载内容。 */
    head: (path: string, query?: NativeQuery, options?: NativeOptions) =>
      send<undefined>("HEAD", path, query, undefined, options),
    /** 查询注册的命名空间。 */
    async hasNamespace(name: string, options?: NativeOptions) {
      return (await index(options)).data.namespaces?.includes(name) ?? false;
    },
    /** 按索引中的确切路由模式检查注册状态，不执行服务器提供的正则。 */
    async hasRoute(pattern: string, options?: NativeOptions) {
      return Object.hasOwn((await index(options)).data.routes ?? {}, "/" + pattern.replace(/^\//, ""));
    },
    /** 获取远程定义并注册可由标准内容控制器管理的新资源。 */
    async registerResources(readContext: "view" | "edit" = "view") {
      const [posts, taxes] = await Promise.all([
        site.getRemotePostTypes(readContext),
        site.getRemoteTaxonomies(undefined, readContext),
      ]);
      const { registry } = context;
      const used = new Set(dedicatedRoutes.map((route) => "wp/v2/" + route));
      /** 以大小写无关的完整路由判重，保护当前实例中手动注册的类型。 */
      function claim(type: Pick<RemoteType, "restNamespace" | "restBase">) {
        const path = ((type.restNamespace || "wp/v2") + "/" + type.restBase).toLowerCase();
        if (used.has(path)) return false;
        used.add(path);
        return true;
      }
      for (const slug of registry.getPostTypes()) claim(registry.getPostType(slug)!);
      for (const slug of registry.getTaxonomies()) claim(registry.getTaxonomy(slug)!);
      const postTypes: string[] = [],
        taxonomies: string[] = [];
      for (const type of Object.values(posts)) {
        if (!available(type, "post") || registry.postTypeExists(type.slug) || !claim(type)) continue;
        registry.registerPostType(type.slug, {
          showInRest: true,
          hierarchical: type.hierarchical,
          restBase: type.restBase,
          restNamespace: type.restNamespace,
          taxonomies: type.taxonomies,
          supports: isPlainObject(type.supports) ? type.supports : undefined,
        });
        postTypes.push(type.slug);
      }
      for (const tax of Object.values(taxes)) {
        if (!available(tax, "taxonomy") || registry.taxonomyExists(tax.slug) || !claim(tax)) continue;
        registry.registerTaxonomy(tax.slug, tax.types ?? [], {
          showInRest: true,
          hierarchical: tax.hierarchical,
          restBase: tax.restBase,
          restNamespace: tax.restNamespace,
        });
        taxonomies.push(tax.slug);
      }
      return { postTypes, taxonomies };
    },
  };
}
