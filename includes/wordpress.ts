import { createNativeApi, type NativeApi } from "./native/index.js";
import { createUserApi } from "./resources/user/index.js";
import { createRevisionApi } from "./resources/revision/index.js";
import { createNavMenuApi } from "./resources/nav-menu/index.js";
import { createSiteApi } from "./resources/site.js";
import { createPluginApi } from "./resources/plugin.js";
import { createThemeApi } from "./resources/theme.js";
import { createPostApi } from "./resources/post/index.js";
import { createPageApi } from "./resources/page.js";
import { createTermApi } from "./resources/term/index.js";
import { createAttachmentApi } from "./resources/attachment/index.js";
import { createWordPressContext, type WordPressContext } from "./context.js";
import { createMetaApi } from "./resources/meta.js";
import type { RestRequester } from "../client/index.js";
import { createWordPressRegistry, type WordPressRegistry } from "./registry/index.js";

/** 绑定站点与注册表，向扩展保留传入客户端的完整类型。 */
export function createWordPress<TClient extends RestRequester>(
  client: TClient,
  registry: WordPressRegistry = createWordPressRegistry(),
) {
  const context = createWordPressContext(client, registry);
  const native: NativeApi = createNativeApi(context);
  const attachments = createAttachmentApi(context);
  const posts = createPostApi(context, attachments);
  return {
    /** 原生 REST 资源和站点索引。 */
    native,
    ...posts,
    ...createPageApi(posts),
    ...createUserApi(context),
    ...createRevisionApi(context),
    ...createTermApi(context),
    ...registry,
    ...createNavMenuApi(context),
    ...createSiteApi(context),
    ...createPluginApi(context),
    ...createThemeApi(context),
    ...createMetaApi(context),
    ...attachments,
    /** 安装可信宿主提供的扩展，返回其独立接口，不覆盖 SDK 的同名方法。 */
    extend<T>(install: WordPressExtension<T, TClient>): T {
      return install(context);
    },
    /** 当前站点的注册表，可显式传入其他实例以共享类型定义。 */
    registry,
    /** 原始资源操作与原生对象操作共用同一注册表。 */
    rest: context.rest,
  };
}

/** 绑定通信能力与注册表的 WordPress 原生操作实例。 */
export type WordPress<TClient extends RestRequester = RestRequester> = ReturnType<typeof createWordPress<TClient>>;

/** 外部程序可注册站点类型、封装通用资源或实现自己的 REST 协议。 */
export type WordPressExtension<T, TClient extends RestRequester = RestRequester> = (
  context: WordPressContext<TClient>,
) => T;
