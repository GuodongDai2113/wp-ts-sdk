import type { RestRequester } from "../../client/index.js";
import { checkedFields, endpoints, slug, contextQuery, type ReadContext } from "../rest/endpoints.js";

/** 主题的启用状态。 */
export type ThemeStatus = "active" | "inactive";
/** 网络启用仅适用于多站点。 */
export type PluginStatus = ThemeStatus | "network-active";

/** 核心插件信息，保留站点附加的响应字段。 */
export interface PluginInfo extends Record<string, unknown> {
  /** 插件入口标识，不含 .php 扩展名。 */
  plugin: string;
  /** 插件显示名称。 */
  name?: string;
  /** 当前启用状态。 */
  status: PluginStatus;
  /** 插件版本。 */
  version?: string;
}

/** 主题元信息。 */
export interface ThemeInfo extends Record<string, unknown> {
  /** 主题样式表目录标识。 */
  stylesheet: string;
  /** 模板目录，子主题指向父主题。 */
  template?: string;
  /** 当前启用状态。 */
  status: ThemeStatus;
  /** 主题版本。 */
  version?: string;
  /** 主题名称。 */
  name?: { /** 原始名称。 */ raw?: string; /** 渲染名称。 */ rendered?: string };
}

/** 已安装插件列表参数。 */
export interface PluginQuery {
  /** 搜索插件名称或描述。 */
  search?: string;
  /** 匹配一个或多个启用状态。 */
  status?: PluginStatus | PluginStatus[];
  /** 请求的读取上下文。 */
  context?: ReadContext;
}

/** 校验并逐段编码插件入口和主题目录，禁止把路径分隔符当成名称发送。 */
function softwarePath(base: "plugins" | "themes", key: string) {
  if (typeof key !== "string") throw new TypeError("Invalid software identifier.");
  const parts = key.split("/");
  if (
    parts.length > 2 ||
    parts.some(
      (part) =>
        !part.trim() ||
        part === "." ||
        part === ".." ||
        /[\\:<>*?"|#%\x00-\x1f]/.test(part) ||
        (base === "plugins" && part.includes(".")),
    )
  )
    throw new TypeError("Invalid software identifier.");
  return base + "/" + parts.map(encodeURIComponent).join("/");
}

/** 严格校验状态值，列表采用 WordPress 接受的多值参数。 */
function statuses(value: PluginStatus | PluginStatus[] | undefined, network: boolean) {
  if (value === undefined) return undefined;
  const values = Array.isArray(value) ? value : [value];
  if (!values.length || values.some((v) => v !== "active" && v !== "inactive" && !(network && v === "network-active")))
    throw new TypeError("Invalid software status.");
  return values;
}

/** 仅通过核心插件和主题控制器管理站点软件，不推测第三方写入路由。 */
export function createSoftwareApi(client: RestRequester) {
  const api = endpoints(client);
  return {
    /** 获取全部匹配的插件，核心控制器不提供分页。 */
    get_plugins(input: PluginQuery = {}) {
      const { search, status, context } = checkedFields(input, ["search", "status", "context"]);
      if (search !== undefined && typeof search !== "string") throw new TypeError("Invalid search.");
      return api.list<PluginInfo>("plugins", { search, status: statuses(status, true), ...contextQuery(context) });
    },
    /** 使用插件集合中返回的 plugin 标识读取单项。 */
    get_plugin(plugin: string, context?: ReadContext) {
      return api.object<PluginInfo>(softwarePath("plugins", plugin), contextQuery(context));
    },
    /** 从 WordPress.org 按别名安装插件，默认保持停用。 */
    install_plugin(name: string, status: PluginStatus = "inactive") {
      if (typeof status !== "string") throw new TypeError("Invalid plugin status.");
      statuses(status, true);
      return api.object<PluginInfo>("plugins", undefined, { slug: slug(name), status });
    },
    /** 只切换插件状态，不执行版本升级。 */
    update_plugin_status(plugin: string, status: PluginStatus) {
      if (typeof status !== "string") throw new TypeError("Invalid plugin status.");
      statuses(status, true);
      return api.object<PluginInfo>(softwarePath("plugins", plugin), undefined, { status });
    },
    /** 明确确认后删除已停用插件，不代为停用。 */
    delete_plugin(plugin: string, confirm: true) {
      return api.remove<PluginInfo>(softwarePath("plugins", plugin), confirm);
    },
    /** 按状态查询主题列表。 */
    get_themes(status?: ThemeStatus | ThemeStatus[]) {
      return api.list<ThemeInfo>("themes", { status: statuses(status, false) });
    },
    /** 根据样式表目录读取主题。 */
    get_theme(stylesheet: string) {
      return api.object<ThemeInfo>(softwarePath("themes", stylesheet));
    },
    /** 返回启用的主题，若服务端没有返回则为 undefined。 */
    async get_active_theme() {
      const themes = await api.list<ThemeInfo>("themes", { status: ["active"] });
      return themes.find((theme) => theme.status === "active");
    },
  };
}
