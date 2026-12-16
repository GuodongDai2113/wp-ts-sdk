import { createMenuApi } from "./resources/menu.js";
import { createSiteApi } from "./resources/site.js";
import { createSoftwareApi } from "./resources/software.js";
import { createMediaApi } from "./resources/media.js";
import { createMetaApi } from "./resources/meta.js";
import { isJsonObject } from "./shared/objects.js";
import type { RestRequester } from "../client/index.js";
import { createWordPressRegistry, type WordPressRegistry } from "./registry/index.js";
import { createWordPressRest } from "./rest/index.js";
import { executeResourcePage, iterateResourcePages } from "./rest/read/query.js";
import { postFromRest, termFromRest } from "./rest/entities.js";
import { postQueryInput, termQueryInput, type PostQueryArgs, type TermQueryArgs } from "./rest/read/query-adapter.js";
import {
  normalizePostWrite,
  normalizeTermWrite,
  type PostWriteFields,
  type PostUpdateFields,
  type TermWriteFields,
  type TermUpdateFields,
} from "./rest/write/write-fields.js";

/** 绑定一个站点的原生注册表。 */
export function createWordPress(client: RestRequester, registry: WordPressRegistry = createWordPressRegistry()) {
  const rest = createWordPressRest(client, registry);
  const resolve = rest.resolve;
  const media = createMediaApi(client);
  /** 执行文章查询并在独立模型上记录本次分页结果。 */
  async function query_posts(args: PostQueryArgs = {}) {
    const { query, request } = postQueryInput(args, registry);
    const postType = query.query_vars.post_type;
    const page = await executeResourcePage(client, request);
    const posts = page.items.map((row) => postFromRest(row, Array.isArray(postType) ? postType[0] : postType));
    return Object.assign(query, {
      /** 当前页文章对象。 */
      posts,
      /** 当前页实际返回数量。 */
      post_count: posts.length,
      /** 所有匹配的文章总数。 */
      found_posts: page.pagination.total,
      /** 当前分页大小对应的总页数。 */
      max_num_pages: page.pagination.totalPages,
      /** 本次 REST 响应的分页信息。 */
      pagination: page.pagination,
    });
  }
  /** 执行分类项查询并保留规范化参数和分页统计。 */
  async function query_terms(args: TermQueryArgs = {}) {
    const { query, request } = termQueryInput(args, registry);
    const page = await executeResourcePage(client, request);
    const terms = page.items.map((row) => termFromRest(row, query.query_vars.taxonomy?.[0] ?? "category"));
    return Object.assign(query, {
      /** 本页分类项。 */
      terms,
      /** 本页实际数量。 */
      term_count: terms.length,
      /** 匹配的分类项总数。 */
      found_terms: page.pagination.total,
      /** 总页数。 */
      max_num_pages: page.pagination.totalPages,
      /** 本次 REST 响应的分页信息。 */
      pagination: page.pagination,
    });
  }
  /** 按对象中的 ID 更新文章。 */
  async function wp_update_post(input: PostUpdateFields) {
    if (arguments.length !== 1 || !isJsonObject(input)) throw new TypeError("Expected one post object.");
    const { ID, ...values } = input;
    const { type, data } = normalizePostWrite(values);
    const target = resolve("post", type);
    return postFromRest(await rest.update({ target, id: ID, data }), type);
  }
  /** 按对象中的 term_id 更新分类项。 */
  async function wp_update_term(input: TermUpdateFields) {
    if (arguments.length !== 1 || !isJsonObject(input)) throw new TypeError("Expected one term object.");
    const { term_id, ...values } = input;
    const { type, data } = normalizeTermWrite(values);
    const target = resolve("taxonomy", type);
    return termFromRest(await rest.update({ target, id: term_id, data }), type);
  }
  /** 按指定起点逐页读取文章，偏移量与页码只能选择一种。 */
  function iterate_posts(args: PostQueryArgs = {}) {
    const filters = structuredClone(args);
    if (filters.paged !== undefined && filters.offset !== undefined) throw new TypeError("Choose page or offset.");
    /** 按需解析查询，将每个 REST 结果转换为文章模型。 */
    async function* posts() {
      const { query, request } = postQueryInput(filters, registry);
      const type = query.query_vars.post_type;
      for await (const row of iterateResourcePages(client, request))
        yield postFromRest(row, Array.isArray(type) ? type[0] : type);
    }
    return posts();
  }

  /** 使用通用资源写入流程创建文章或页面。 */
  async function wp_insert_post(input: PostWriteFields) {
    if (arguments.length !== 1 || !isJsonObject(input)) throw new TypeError("Expected one post object.");
    const { type: postType, data } = normalizePostWrite(input);
    const target = resolve("post", postType);
    return postFromRest(await rest.create({ target, data }), postType);
  }

  return {
    ...registry,
    ...createMenuApi(client),
    ...createSiteApi(client),
    ...createSoftwareApi(client),
    ...createMetaApi(rest),
    ...media,
    /** 安装可信宿主提供的扩展，返回其独立接口，不覆盖 SDK 的同名方法。 */
    extend<T>(install: WordPressExtension<T>): T {
      return install({ registry, rest, client });
    },
    iterate_posts,
    /** 以页码或偏移量逐条遍历分类项，提前退出不会预取下一页。 */
    iterate_terms(args: TermQueryArgs = {}) {
      const filters = structuredClone(args);
      if (filters.paged !== undefined && filters.offset !== undefined) throw new TypeError("Choose page or offset.");
      /** 按需解析分类法，保留调用方指定的起始位置。 */
      async function* terms() {
        const { query, request } = termQueryInput(filters, registry);

        for await (const row of iterateResourcePages(client, request))
          yield termFromRest(row, query.query_vars.taxonomy?.[0] ?? "category");
      }
      return terms();
    },
    /** 当前站点的注册表，可显式传入其他实例以共享类型定义。 */
    registry,
    /** 原始资源操作与原生对象操作共用同一注册表。 */
    rest,
    query_posts,
    query_terms,
    wp_update_post,
    wp_update_term,
    /** 按原生标识读取单篇文章，省略类型时使用普通文章端点。 */
    async get_post(id: number, postType = "post", context?: "view" | "edit") {
      if (postType === "attachment") return postFromRest(await media.get_media(id, context), postType);
      const target = resolve("post", postType);
      return postFromRest(await rest.get({ target, id, context }), postType);
    },
    /** 按原生文章条件读取一页文章及分页信息。 */
    async get_posts(args: PostQueryArgs = {}) {
      const { posts, pagination } = await query_posts(args);
      return { items: posts, pagination };
    },
    /** 按分类法和编号读取单个分类项。 */
    async get_term(id: number, taxonomy = "category", context?: "view" | "edit") {
      const target = resolve("taxonomy", taxonomy);
      return termFromRest(await rest.get({ target, id, context }), taxonomy);
    },
    /** 按原生分类条件读取一页分类项及分页信息。 */
    async get_terms(args: TermQueryArgs = {}) {
      const { terms, pagination } = await query_terms(args);
      return { items: terms, pagination };
    },

    wp_insert_post,
    /** 读取单个页面，支持编辑上下文。 */
    async get_page(id: number, context?: "edit" | "view") {
      return postFromRest(await rest.get({ target: resolve("post", "page"), id, context }), "page");
    },
    /** 分页查询页面，可按父级、排序值、时间和状态筛选。 */
    async get_pages(args: PageQueryArgs = {}) {
      const { posts, pagination } = await query_posts({ ...args, post_type: "page" });
      return { items: posts, pagination };
    },
    /** 逐条遍历页面。 */
    iterate_pages: (args: PageQueryArgs = {}) => iterate_posts({ ...args, post_type: "page" }),
    /** 创建页面并沿用文章写入的父级检查。 */
    create_page: (input: PageFields) => wp_insert_post({ ...input, post_type: "page" }),
    /** 修改指定页面，路径编号优先于任何外部字段。 */
    update_page: (id: number, input: PageFields) => wp_update_post({ ...input, ID: id, post_type: "page" }),
    /** 删除页面，默认请求回收。 */
    delete_page: (id: number, force = false) => rest.delete({ target: resolve("post", "page"), id, force }),

    /** 默认请求移入回收站，不在失败后切换为永久删除。 */
    async wp_delete_post(id: number, postType = "post", force = false) {
      return rest.delete({ target: resolve("post", postType), id, force });
    },
    /** 在指定分类法下创建分类项。 */
    async wp_insert_term(input: TermWriteFields) {
      if (arguments.length !== 1 || !isJsonObject(input)) throw new TypeError("Expected one term object.");
      const { type: taxonomy, data } = normalizeTermWrite(input);
      const target = resolve("taxonomy", taxonomy);
      return termFromRest(await rest.create({ target, data }), taxonomy);
    },

    /** 分类项无回收站，直接使用分类端点的永久删除策略。 */
    async wp_delete_term(id: number, taxonomy = "category") {
      return rest.delete({ target: resolve("taxonomy", taxonomy), id });
    },
  };
}

/** 绑定通信能力与注册表的 WordPress 原生操作实例。 */
export type WordPress = ReturnType<typeof createWordPress>;

/** 外部程序可注册站点类型、封装通用资源或实现自己的 REST 协议。 */
export type WordPressExtension<T> = (context: {
  /** 当前站点的类型注册表。 */
  registry: WordPressRegistry;
  /** 当前站点的通用资源接口。 */
  rest: ReturnType<typeof createWordPressRest>;
  /** 仅供可信扩展使用的已绑定客户端。 */
  client: RestRequester;
}) => T;

/** 页面查询复用文章条件，排除普通文章专用的置顶筛选。 */
export type PageQueryArgs = Omit<PostQueryArgs, "post_type" | "sticky" | "ignore_sticky_posts">;
/** 页面写入使用固定类型，排除置顶与文章形式。 */
export type PageFields = Omit<PostWriteFields, "post_type" | "sticky" | "format">;
