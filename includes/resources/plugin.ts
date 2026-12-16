import { checkedFields, slug, contextQuery } from "../controllers/internal.js";
import type { ReadContext } from "../controllers/index.js";

import { definitions } from "./definitions.js";
import type { WordPressContext } from "../context.js";

import { extensionPath, extensionStatuses } from "../shared/extension.js";
/** 网络启用仅适用于多站点。 */
export type PluginStatus = "active" | "inactive" | "network-active";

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

/** 已安装插件列表参数。 */
export interface PluginQuery {
  /** 搜索插件名称或描述。 */
  search?: string;
  /** 匹配一个或多个启用状态。 */
  status?: PluginStatus | PluginStatus[];
  /** 请求的读取上下文。 */
  context?: ReadContext;
}

/** 插件允许的单站及网络启用状态。 */
const pluginStatuses: readonly PluginStatus[] = ["active", "inactive", "network-active"];

/** 通过插件控制器读取、安装、启停及删除插件。 */
export function createPluginApi({ rest }: WordPressContext) {
  const api = rest.controller(definitions.plugins);
  return {
    /** 获取全部匹配的插件，核心控制器不提供分页。 */
    getPlugins(input: PluginQuery = {}) {
      const { search, status, context } = checkedFields(input, ["search", "status", "context"]);
      if (search !== undefined && typeof search !== "string") throw new TypeError("Invalid search.");
      return api.list<PluginInfo>({
        search,
        status: extensionStatuses(status, pluginStatuses),
        ...contextQuery(context),
      });
    },
    /** 使用插件集合中返回的 plugin 标识读取单项。 */
    getPlugin(plugin: string, context?: ReadContext) {
      return api.get<PluginInfo>(extensionPath("plugins", plugin), contextQuery(context));
    },
    /** 从 WordPress.org 按别名安装插件，默认保持停用。 */
    installPlugin(name: string, status: PluginStatus = "inactive") {
      if (typeof status !== "string") throw new TypeError("Invalid plugin status.");
      extensionStatuses(status, pluginStatuses);
      return api.post<PluginInfo>({ slug: slug(name), status });
    },
    /** 只切换插件状态，不执行版本升级。 */
    updatePluginStatus(plugin: string, status: PluginStatus) {
      if (typeof status !== "string") throw new TypeError("Invalid plugin status.");
      extensionStatuses(status, pluginStatuses);
      return api.post<PluginInfo>({ status }, extensionPath("plugins", plugin));
    },
    /** 明确确认后删除已停用插件，不代为停用。 */
    deletePlugin(plugin: string, confirm: true) {
      return api.remove<PluginInfo>(extensionPath("plugins", plugin), confirm);
    },
  };
}
