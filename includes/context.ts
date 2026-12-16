import { createWordPressRest } from "./controllers/index.js";
import type { WordPressRest } from "./controllers/index.js";

import { resourceSource } from "./resources/routes.js";
import type { RestRequester } from "../client/index.js";
import type { WordPressRegistry } from "./registry/index.js";

/** 各资源接口与扩展共享的站点上下文，保留调用方客户端的完整类型。 */
export interface WordPressContext<TClient extends RestRequester = RestRequester> {
  /** 当前站点使用的请求客户端。 */
  readonly client: TClient;
  /** 本站点可动态调整的类型注册表。 */
  readonly registry: WordPressRegistry;
  /** 绑定同一客户端和注册表的资源操作。 */
  readonly rest: WordPressRest;
}

/** 为单个站点创建资源上下文，避免不同站点之间共享请求状态。 */
export function createWordPressContext<TClient extends RestRequester>(
  client: TClient,
  registry: WordPressRegistry,
): WordPressContext<TClient> {
  return { client, registry, rest: createWordPressRest(client, resourceSource(registry)) };
}
