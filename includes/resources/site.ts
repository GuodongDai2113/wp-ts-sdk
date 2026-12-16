import type { RestRequester } from "../../client/index.js";
import { endpoints, contextQuery, slug, type ReadContext } from "../rest/endpoints.js";
import { isJsonObject } from "../shared/objects.js";

/** 站点公开的文章类型或分类法定义，仅表示远程能力。 */
export interface RemoteType extends Record<string, unknown> {
  /** 原生标识。 */
  slug: string;
  /** 显示名称。 */
  name?: string;
  /** 是否支持层级。 */
  hierarchical?: boolean;
  /** REST 路由名称。 */
  rest_base?: string;
  /** REST 命名空间。 */
  rest_namespace?: string;
  /** 分类法关联的文章类型列表。 */
  types?: string[];
  /** 文章类型关联的分类法列表。 */
  taxonomies?: string[];
}

/** 远程文章状态定义。 */
export interface RemoteStatus extends Record<string, unknown> {
  /** 状态标识。 */
  slug: string;
  /** 状态名称。 */
  name?: string;
  /** 是否公开可见。 */
  public?: boolean;
}

/** 核心站点设置的可写字段，实际可用性由站点及权限决定。 */
export interface SiteSettings {
  /** 站点标题。 */
  title?: string;
  /** 站点描述。 */
  description?: string;
  /** WordPress 安装地址。 */
  url?: string;
  /** 管理员邮箱。 */
  email?: string;
  /** 站点时区。 */
  timezone?: string;
  /** 日期格式。 */
  date_format?: string;
  /** 时间格式。 */
  time_format?: string;
  /** 一周的第一天，周日为零。 */
  start_of_week?: number;
  /** 站点语言代码。 */
  language?: string;
  /** 是否转换表情符号。 */
  use_smilies?: boolean;
  /** 默认分类编号。 */
  default_category?: number;
  /** 默认文章形式。 */
  default_post_format?: string;
  /** 每页文章条数。 */
  posts_per_page?: number;
  /** 首页显示最新文章或固定页面。 */
  show_on_front?: "posts" | "page";
  /** 首页编号。 */
  page_on_front?: number;
  /** 文章列表页编号。 */
  page_for_posts?: number;
  /** 隐私政策页编号。 */
  page_for_privacy_policy?: number;
  /** 默认通告状态。 */
  default_ping_status?: "open" | "closed";
  /** 默认评论状态。 */
  default_comment_status?: "open" | "closed";
  /** 站点图标附件编号。 */
  site_icon?: number;
  /** 站点标志附件编号。 */
  site_logo?: number;
}

/** 读取时保留额外字段，允许核心对无效选项返回空值。 */
export type SiteSettingsResponse = { [K in keyof SiteSettings]?: SiteSettings[K] | null } & Record<string, unknown>;

/** 核心选项逐项检查，拒绝静默重置或发送未声明的设置。 */
function validSetting(key: string, value: unknown): boolean {
  switch (key) {
    case "title":
    case "description":
    case "timezone":
    case "language":
    case "date_format":
    case "time_format":
    case "default_post_format":
      return typeof value === "string";
    case "url": {
      if (typeof value !== "string" || !URL.canParse(value)) return false;
      const address = new URL(value);
      return ["http:", "https:"].includes(address.protocol) && !address.username && !address.password;
    }
    case "email":
      return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    case "start_of_week":
      return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 6;
    case "use_smilies":
      return typeof value === "boolean";
    case "posts_per_page":
    case "default_category":
      return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
    case "site_logo":
    case "site_icon":
    case "page_on_front":
    case "page_for_posts":
    case "page_for_privacy_policy":
      return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
    case "show_on_front":
      return value === "posts" || value === "page";
    case "default_comment_status":
    case "default_ping_status":
      return value === "open" || value === "closed";
    default:
      return false;
  }
}

/** 读取站点类型、状态和设置，不自动改写调用方维护的注册表。 */
export function createSiteApi(client: RestRequester) {
  const api = endpoints(client);
  return {
    /** 读取核心和站点扩展公开的设置。 */
    get_site_settings: () => api.object<SiteSettingsResponse>("settings"),
    /** 仅提交显式指定的核心设置。 */
    update_site_settings(input: SiteSettings) {
      if (!isJsonObject(input)) throw new TypeError("Expected site settings.");
      const body = { ...input };
      for (const [key, value] of Object.entries(body))
        if (!validSetting(key, value)) throw new TypeError("Invalid site setting: " + key);
      return api.object<SiteSettingsResponse>("settings", undefined, body);
    },
    /** 查询已公开的远程文章类型。 */
    get_remote_post_types: (context?: ReadContext) => api.map<RemoteType>("types", contextQuery(context)),
    /** 查询指定的远程文章类型。 */
    get_remote_post_type: (name: string, context?: ReadContext) =>
      api.object<RemoteType>("types/" + slug(name), contextQuery(context)),
    /** 查询全部或属于某类文章的远程分类法。 */
    get_remote_taxonomies: (type?: string, context?: ReadContext) =>
      api.map<RemoteType>("taxonomies", {
        type: type === undefined ? undefined : slug(type),
        ...contextQuery(context),
      }),
    /** 查询单个远程分类法的资源定义。 */
    get_remote_taxonomy: (name: string, context?: ReadContext) =>
      api.object<RemoteType>("taxonomies/" + slug(name), contextQuery(context)),
    /** 查询可见的文章状态集合。 */
    get_post_statuses: (context?: ReadContext) => api.map<RemoteStatus>("statuses", contextQuery(context)),
    /** 查询单个文章状态定义。 */
    get_post_status: (name: string, context?: ReadContext) =>
      api.object<RemoteStatus>("statuses/" + slug(name), contextQuery(context)),
  };
}
