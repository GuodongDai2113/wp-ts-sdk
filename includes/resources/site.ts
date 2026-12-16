import { contextQuery, slug } from "../controllers/internal.js";
import type { ReadContext } from "../controllers/index.js";

import { definitions } from "./definitions.js";
import type { WordPressContext } from "../context.js";
import { isPlainObject } from "../shared/objects.js";

/** 站点公开的文章类型或分类法定义，仅表示远程能力。 */
export interface RemoteType extends Record<string, unknown> {
  /** 原生标识。 */
  slug: string;
  /** 显示名称。 */
  name?: string;
  /** 是否支持层级。 */
  hierarchical?: boolean;
  /** REST 路由名称。 */
  restBase?: string;
  /** REST 命名空间。 */
  restNamespace?: string;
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
  dateFormat?: string;
  /** 时间格式。 */
  timeFormat?: string;
  /** 一周的第一天，周日为零。 */
  startOfWeek?: number;
  /** 站点语言代码。 */
  language?: string;
  /** 是否转换表情符号。 */
  useSmilies?: boolean;
  /** 默认分类编号。 */
  defaultCategory?: number;
  /** 默认文章形式。 */
  defaultPostFormat?: string;
  /** 每页文章条数。 */
  postsPerPage?: number;
  /** 首页显示最新文章或固定页面。 */
  showOnFront?: "posts" | "page";
  /** 首页编号。 */
  pageOnFront?: number;
  /** 文章列表页编号。 */
  pageForPosts?: number;
  /** 隐私政策页编号。 */
  pageForPrivacyPolicy?: number;
  /** 默认通告状态。 */
  defaultPingStatus?: "open" | "closed";
  /** 默认评论状态。 */
  defaultCommentStatus?: "open" | "closed";
  /** 站点图标附件编号。 */
  siteIcon?: number;
  /** 站点标志附件编号。 */
  siteLogo?: number;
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
    case "dateFormat":
    case "timeFormat":
    case "defaultPostFormat":
      return typeof value === "string";
    case "url": {
      if (typeof value !== "string" || !URL.canParse(value)) return false;
      const address = new URL(value);
      return ["http:", "https:"].includes(address.protocol) && !address.username && !address.password;
    }
    case "email":
      return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    case "startOfWeek":
      return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 6;
    case "useSmilies":
      return typeof value === "boolean";
    case "postsPerPage":
    case "defaultCategory":
      return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
    case "siteLogo":
    case "siteIcon":
    case "pageOnFront":
    case "pageForPosts":
    case "pageForPrivacyPolicy":
      return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
    case "showOnFront":
      return value === "posts" || value === "page";
    case "defaultCommentStatus":
    case "defaultPingStatus":
      return value === "open" || value === "closed";
    default:
      return false;
  }
}

/** 读取站点类型、状态和设置，不自动改写调用方维护的注册表。 */
export function createSiteApi({ rest }: WordPressContext) {
  const types = rest.controller(definitions.types);
  const taxonomies = rest.controller(definitions.taxonomies);
  const statuses = rest.controller(definitions.statuses);
  const settings = rest.controller(definitions.settings);
  return {
    /** 读取核心和站点扩展公开的设置。 */
    getSiteSettings: () => settings.get<SiteSettingsResponse>(),
    /** 仅提交显式指定的核心设置。 */
    updateSiteSettings(input: SiteSettings) {
      if (!isPlainObject(input)) throw new TypeError("Expected site settings.");
      const body = { ...input };
      for (const [key, value] of Object.entries(body))
        if (!validSetting(key, value)) throw new TypeError("Invalid site setting: " + key);
      return settings.post<SiteSettingsResponse>(body);
    },
    /** 查询已公开的远程文章类型。 */
    getRemotePostTypes: (context?: ReadContext) => types.map<RemoteType>(contextQuery(context)),
    /** 查询指定的远程文章类型。 */
    getRemotePostType: (name: string, context?: ReadContext) =>
      types.get<RemoteType>(slug(name), contextQuery(context)),
    /** 查询全部或属于某类文章的远程分类法。 */
    getRemoteTaxonomies: (type?: string, context?: ReadContext) =>
      taxonomies.map<RemoteType>({
        type: type === undefined ? undefined : slug(type),
        ...contextQuery(context),
      }),
    /** 查询单个远程分类法的资源定义。 */
    getRemoteTaxonomy: (name: string, context?: ReadContext) =>
      taxonomies.get<RemoteType>(slug(name), contextQuery(context)),
    /** 查询可见的文章状态集合。 */
    getPostStatuses: (context?: ReadContext) => statuses.map<RemoteStatus>(contextQuery(context)),
    /** 查询单个文章状态定义。 */
    getPostStatus: (name: string, context?: ReadContext) =>
      statuses.get<RemoteStatus>(slug(name), contextQuery(context)),
  };
}
