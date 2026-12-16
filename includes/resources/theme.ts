import { definitions } from "./definitions.js";
import type { WordPressContext } from "../context.js";
import { extensionPath, extensionStatuses } from "../shared/extension.js";

/** 主题的启用状态。 */
export type ThemeStatus = "active" | "inactive";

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

/** 读取主题目录及当前启用的主题。 */
export function createThemeApi({ rest }: WordPressContext) {
  const api = rest.controller(definitions.themes);
  /** 按主题状态读取列表，不接受插件专用的网络状态。 */
  function getThemes(status?: ThemeStatus | ThemeStatus[]) {
    return api.list<ThemeInfo>({ status: extensionStatuses(status, ["active", "inactive"]) });
  }
  /** 按样式表目录读取主题，省略目录时获取当前主题。 */
  function getTheme(stylesheet: string): Promise<ThemeInfo>;
  /** 未指定样式表时允许站点没有可见的启用主题。 */
  function getTheme(): Promise<ThemeInfo | undefined>;
  /** 从主题控制器读取指定主题或当前启用主题。 */
  async function getTheme(stylesheet?: string) {
    if (stylesheet !== undefined) return api.get<ThemeInfo>(extensionPath("themes", stylesheet));
    return (await getThemes("active")).find((theme) => theme.status === "active");
  }
  return {
    getThemes,
    getTheme,
    /** 读取当前启用的主题。 */
    getActiveTheme: () => getTheme(),
  };
}
