import type { RouteDefinition } from "../core/route.js";

/** 可通过通用 REST 路由操作的对象类型。 */
export type ResourceType = "post" | "taxonomy";
/** 文章目标由注册的文章类型标识。 */
export interface PostTarget {
  /** 标识文章控制器。 */
  type: "post";
  /** 原生文章类型名称。 */
  postType: string;
}
/** 分类项目标由注册的分类法标识。 */
export interface TermTarget {
  /** 标识分类项控制器。 */
  type: "taxonomy";
  /** 原生分类法名称。 */
  taxonomy: string;
}
/** 按控制器区分同名文章类型与分类法。 */
export type ResourceTarget = PostTarget | TermTarget;

/** 按资源定义的能力，控制请求校验、分页和删除方式。 */
export interface ResourceCapabilities {
  /** 是否允许指定父级。 */
  hierarchical: boolean;
  /** 是否允许按菜单顺序查询与写入。 */
  menuOrder: boolean;
  /** 是否支持文章形式。 */
  postFormats: boolean;
  /** 是否支持置顶及忽略置顶排序。 */
  sticky: boolean;
  /** 是否允许回收，关闭时仅支持永久删除。 */
  trash: boolean;
  /** 是否直接接受偏移量，关闭时通过页码模拟。 */
  offset: boolean;
}
/** 解析站点路由时生成的公共资源属性。 */
interface ResourceRoute extends Required<Pick<RouteDefinition, "route" | "methods">> {
  /** 集合所属的 REST 命名空间，默认使用 wp/v2。 */
  namespace?: string;
  /** 站点注册标识。 */
  slug: string;
  /** 端点能力由资源层按当前注册信息提供。 */
  capabilities: ResourceCapabilities;
}
/** 文章端点支持的关联与字段能力。 */
export interface PostConfig extends ResourceRoute {
  /** 标记文章控制器。 */
  type: "post";
  /** 从分类法标识到 REST 字段的映射。 */
  taxonomies: Readonly<Record<string, string>>;
  /** 开放层级查询的分类法标识。 */
  hierarchicalTaxonomies: readonly string[];
}
/** 分类项端点使用独立的层级与永久删除规则。 */
export interface TermConfig extends ResourceRoute {
  /** 标记分类项控制器。 */
  type: "taxonomy";
}
/** 按端点类型区分文章与分类项配置。 */
export type ResourceConfig = PostConfig | TermConfig;

/** 查询目标及同路由的候选配置，省略条件时枚举所有可见资源。 */
export interface ResourceSource {
  /** 专用控制器占用的完整路径，单段名称默认属于 wp/v2。 */
  reserved: readonly string[];
  /** 按需获取最新配置，保留站点运行时注册变更。 */
  routes(selection?: { /** 控制器类别。 */ type: ResourceType; /** 站点注册标识。 */ slug: string }): ResourceConfig[];
}

/** WordPress REST 资源实体中使用的字段集合。 */
export interface ResourceEntity {
  /** 实体 id。 */
  id?: number;
  /** 内容资源标题对象。 */
  title?: { /** 编辑上下文中的原文。 */ raw?: string; /** 供展示的渲染结果，可能包含 HTML。 */ rendered?: string };
  /** 资源 slug。 */
  slug?: string;
  /** 内容资源状态。 */
  status?: string;
  /** 内容资源摘要对象。 */
  excerpt?: { /** 编辑上下文中的原文。 */ raw?: string; /** 供展示的渲染结果，可能包含 HTML。 */ rendered?: string };
  /** 内容资源正文对象。 */
  content?: { /** 编辑上下文中的原文。 */ raw?: string; /** 供展示的渲染结果，可能包含 HTML。 */ rendered?: string };

  /** 文章分类 id。 */
  categories?: number[];
  /** 站点返回的文章标签编号。 */
  tags?: number[];
  /** 已通过 REST 暴露的 meta。 */
  meta?: Record<string, unknown>;
  /** taxonomy 名称。 */
  name?: string;
  /** taxonomy 描述。 */
  description?: string;
  /** taxonomy 父级 id。 */
  parent?: number;
  /** 允许保留 WordPress 或插件返回的其他字段。 */
  [key: string]: unknown;
}

/** 防止结构赋值绕过另一种资源的字段限制。 */
export type Without<T> = { [K in keyof T]?: never };
