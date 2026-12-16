import { WordPressClient } from "../client/index.js";
import { normalizeBaseUrl } from "../client/internal.js";
import { resolveAccountDirectory } from "./directory.js";
import { AccountStore } from "./store.js";
import type { AccountManager, AccountManagerOptions } from "./types.js";

/** 管理本地账号并按需创建客户端，账号摘要不包含凭据。 */
export function createAccountManager(options: AccountManagerOptions = {}): AccountManager {
  const store = new AccountStore(resolveAccountDirectory(options.directory));
  return {
    /** 读取一次账号凭据，仅允许在同源站点内临时切换路径。 */
    async createClient(name, options = {}) {
      const account = await store.getCredentials(name);
      if (!account) throw new Error("Account not found.");
      const { siteUrl, ...connection } = options;
      const baseUrl = normalizeBaseUrl(siteUrl === undefined ? account.siteUrl : siteUrl);
      if (new URL(baseUrl).origin !== new URL(account.siteUrl).origin) {
        throw new Error("Site URL override must have the same origin as the saved site URL.");
      }
      return new WordPressClient({
        ...connection,
        /** 采用保存的账号名称，禁止调用方覆盖身份。 */
        name: account.name,
        /** 使用已通过同源校验的站点地址。 */
        baseUrl,
        /** 将当前凭据复制给实例，不保留对账号存储的引用。 */
        authentication: {
          /** 保存的登录用户名。 */
          username: account.username,
          /** 本次连接使用的应用密码。 */
          applicationPassword: account.appPassword,
        },
      });
    },
    /** 新增账号并返回摘要。 */
    create: (input) => store.create(input),
    /** 按名称读取账号摘要。 */
    get: (name) => store.get(name),
    /** 列出全部账号摘要。 */
    list: () => store.list(),
    /** 更新指定账号并返回最新摘要。 */
    update: (name, patch) => store.update(name, patch),
    /** 删除指定的本地配置。 */
    remove: (name) => store.remove(name),
  };
}
