import { AccountStore } from "./store.js";
import type { AccountManager, AccountManagerOptions } from "./types.js";

/** 创建仅提供本地配置增删改查的管理器，凭据读取能力由客户端内部使用。 */
export function createAccountManager(options: AccountManagerOptions = {}): AccountManager {
  const store = new AccountStore(options);
  return {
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
