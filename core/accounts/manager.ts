import { ConfigStore, type ConfigStoreOptions, type StoredClient, type ConfigurationClient } from "./store.js";

/** 前端管理列表支持的筛选与分页条件。 */
export interface AccountQuery {
  /** 模糊匹配账号名称、登录名和站点地址，忽略大小写。 */
  search?: string;
  /** 页码，从一开始。 */
  page?: number;
  /** 每页数量，默认二十，最大一百。 */
  per_page?: number;
}

/** 在受信任的 Node.js 宿主创建账号管理接口，所有返回值均不包含密码和密文。 */
export function createAccountManager(options: ConfigStoreOptions = {}) {
  const store = new ConfigStore(options);
  /** 按名称读取一条可展示的账号记录，未找到时返回空值。 */
  async function get(name: string): Promise<ConfigurationClient | null> {
    if (typeof name !== "string" || !name.trim()) throw new TypeError("Invalid account name.");
    return (await store.listClientsForConfiguration()).find((row) => row.name === name.trim()) ?? null;
  }
  return {
    /** 新建本地连接配置，重名时拒绝覆盖。 */
    async create(input: StoredClient): Promise<ConfigurationClient> {
      const snapshot = { ...input };
      const saved = await store.saveClient(snapshot);
      return { ...saved, username: snapshot.username.trim(), passwordSet: true };
    },
    get,
    /** 获取按名称排序的全部账号摘要。 */
    list: () => store.listClientsForConfiguration(),
    /** 先过滤再分页，保留匹配总数和总页数。 */
    async query({ search = "", page = 1, per_page = 20 }: AccountQuery = {}) {
      if (
        typeof search !== "string" ||
        !Number.isSafeInteger(page) ||
        page < 1 ||
        !Number.isSafeInteger(per_page) ||
        per_page < 1 ||
        per_page > 100
      )
        throw new TypeError("Invalid account query.");
      const needle = search.trim().toLowerCase();
      const matches = (await store.listClientsForConfiguration()).filter(({ name, username, siteUrl }) =>
        [name, username, siteUrl].some((value) => value.toLowerCase().includes(needle)),
      );
      const start = (page - 1) * per_page;
      return {
        /** 当前页结果。 */
        items: matches.slice(start, start + per_page),
        /** 筛选后的账号数和总页数。 */
        pagination: { total: matches.length, totalPages: Math.ceil(matches.length / per_page) },
      };
    },
    /** 局部修改账号，改名时可省略密码。 */
    update: (name: string, patch: Partial<StoredClient>) => store.updateClient(name, patch),
    /** 只移除本地连接记录。 */
    remove: (name: string) => store.removeClient(name),
  };
}

/** 提供给前端适配层使用的账号管理接口类型。 */
export type AccountManager = ReturnType<typeof createAccountManager>;
