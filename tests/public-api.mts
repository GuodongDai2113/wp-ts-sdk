import type { WordPress, SiteSettings, PluginStatus, MenuItem, MediaItem, Post } from "@jellydai/wp-ts-sdk";

/** 模拟外部 TypeScript 项目的调用方式，只编译声明，不执行任何站点操作。 */
export async function verifyPublicApi(wp: WordPress, status: PluginStatus) {
  const settings: SiteSettings = { showOnFront: "page", pageOnFront: 8 };
  await wp.updateSiteSettings(settings);
  const pages: Post[] = (await wp.getPages({ parent: 0, orderBy: "menuOrder" })).items;
  const entry: MenuItem = await wp.createMenuItem({ menus: 1, type: "post_type", object: "page", objectId: 8 });
  const file: MediaItem = await wp.editMedia(4, "https://example.invalid/file.jpg", [
    { type: "rotate", args: { angle: 90 } },
  ]);
  const plugins = await wp.getPlugins({ status });
  const themes = await wp.getThemes("active");
  const definitions = await wp.getRemoteTaxonomies("post");
  const posts = await wp.getPosts({
    taxQuery: {
      relation: "OR",
      clauses: [
        { taxonomy: "category", operator: "AND", terms: [1, 2] },
        { taxonomy: "post_tag", operator: "NOT IN", terms: [3] },
      ],
    },
  });
  // @ts-expect-error 永久删除必须传入明确确认。
  await wp.deletePlugin("example/main");
  // @ts-expect-error 页面不允许设置文章置顶。
  await wp.updatePage(1, { sticky: true });
  // @ts-expect-error 主题不支持网络启用状态。
  await wp.getThemes("network-active");
  return { pages, entry, file, plugins, themes, definitions, posts };
}

import { ClientError, type WordPressClient, type RestRequester } from "@jellydai/wp-ts-sdk/client";
import { createWordPress, type WordPressExtension } from "@jellydai/wp-ts-sdk/includes";

/** 验证注册参数和返回对象均不再包含 PHP 后台设置。 */
export function verifyRegistry(wp: WordPress) {
  // @ts-expect-error 固定链接重写规则由服务端处理。
  wp.registerPostType("story", { rewrite: true });
  // @ts-expect-error 分类法注册不接受后台界面配置。
  wp.registerTaxonomy("genre", "story", { show_ui: true });
  // @ts-expect-error 本地注册对象不保存后台文案。
  void wp.getPostType("post")?.labels;
}

/** 验证账号客户端保留身份摘要与批处理能力，普通请求器仍可独立绑定。 */
export async function verifyIncludes(manager: AccountManager, requester: RestRequester) {
  const wp = createWordPress(await manager.createClient("test"));
  const site: WordPress<WordPressClient> = wp;
  const minimal: WordPress = wp;
  const name: WordPressExtension<string | undefined, WordPressClient> = ({ client }) => client.name;
  const url: string = wp.extend(({ client }) => client.siteUrl);
  await wp.extend(({ client }) => client.batch([]));
  // @ts-expect-error 仅提供单次请求的客户端没有批处理能力。
  createWordPress(requester).extend(({ client }) => client.batch([]));
  return { name: site.extend(name), url, minimal };
}
import {
  createAccountManager,
  type Account,
  type AccountManager,
  type AccountManagerOptions,
  type CreateAccountInput,
  type UpdateAccountInput,
} from "@jellydai/wp-ts-sdk/accounts";

/** 编译验证账号管理器创建独立客户端，且摘要不暴露应用密码。 */
export async function verifyAccounts(
  options: AccountManagerOptions,
  input: CreateAccountInput,
  patch: UpdateAccountInput,
) {
  const manager: AccountManager = createAccountManager(options);
  const saved: Account = await manager.create(input);
  // @ts-expect-error 账号摘要不能读取应用密码。
  void saved.appPassword;
  // @ts-expect-error 管理器不提供前端分页查询。
  manager.query();
  const updated = await manager.update(saved.name, patch);
  const client: WordPressClient = await manager.createClient(updated.name, { communication: { retryAttempts: 0 } });
  // @ts-expect-error 从账号创建客户端时不允许覆盖认证身份。
  await manager.createClient(updated.name, { authentication: { token: "test" } });
  return client;
}

/** 验证批处理方法和传输选项在编译阶段受到约束。 */
export async function verifyBatchContract(client: WordPressClient) {
  await client.batch(
    [{ id: "write", request: { method: "PATCH", path: "wp/v2/posts/1", body: { title: "Example" } } }],
    {
      maxItems: 1,
    },
  );
  // @ts-expect-error WordPress 批处理不接受读取请求。
  await client.batch([{ id: "read", request: { method: "GET", path: "wp/v2/posts" } }]);
  // @ts-expect-error 子请求不得独立配置超时。
  await client.batch([{ id: "write", request: { method: "POST", path: "wp/v2/posts", timeoutMs: 100 } }]);
}

/** 仅验证公开声明中的永久删除快照和回收响应类型，不执行删除。 */
export async function verifyDeletionTypes(wp: WordPress) {
  const term = await wp.deleteTerm(7);
  const id: number | undefined = term.previous.id;
  const post = await wp.rest.delete({ target: wp.rest.resolve("post", "post"), id: 7, force: true });
  const deleted: true = post.deleted;
  const media = await wp.deleteMedia(7);
  const mediaId: number = media.deleted ? media.previous.id : media.id;
  return { id, deleted, mediaId };
}

/** 校验附件尺寸、上传选项及经典菜单排序在公开入口的声明。 */
export async function verifyMediaMenu(wp: WordPress, blob: Blob) {
  const uploaded = await wp.uploadMedia(blob, "example.png", { generateSubSizes: false, convertFormat: false });
  const processed = await wp.createMediaSubsizes(uploaded.id);
  const thumbnail: string | undefined = processed.mediaDetails?.sizes?.thumbnail?.sourceUrl;
  const missing: string[] | undefined = processed.missingImageSizes;
  const items = wp.iterateMenuItems({ menus: 1, include: [4, 5], orderBy: "include", order: "asc" });
  // @ts-expect-error 上传策略不能用于附件更新。
  await wp.updateMedia(uploaded.id, { generateSubSizes: true });
  return { thumbnail, missing, items };
}

/** 验证公开异常类型和批处理失败项共享客户端异常基类。 */
export function verifyClientError(
  item: import("@jellydai/wp-ts-sdk/client").BatchResultItem,
  options: import("@jellydai/wp-ts-sdk/client").ClientErrorOptions,
): import("@jellydai/wp-ts-sdk").ClientError {
  return item.state === "failed" ? item.error : new ClientError("Test", options);
}

/** 编译检查模型和业务入口共用查询参数，拒绝服务端专用条件。 */
export function verifyModelQueries(wp: WordPress) {
  // @ts-expect-error 文章缓存由站点管理。
  wp.queryPosts({ cache_results: false });
  // @ts-expect-error 分类项集合不支持任意元数据查询。
  wp.queryTerms({ meta_query: [] });
  // @ts-expect-error 分类条件只能使用分类项编号。
  wp.queryPosts({ taxQuery: [{ taxonomy: "category", field: "slug", terms: "demo" }] });
}

/** 验证模型和资源接口使用相同的 REST 语义，并在编译时拒绝旧的 PHP 参数。 */
export async function verifyResourceFields(wp: WordPress) {
  const book = wp.registerPostType("book", { showInRest: true, restBase: "books" });
  const genre = wp.registerTaxonomy("genre", book.slug, { showInRest: true, restBase: "genres" });
  const post: Post = await wp.createPost({ type: genre.types[0], title: "Example", status: "draft", featuredMedia: 7 });
  const author: number | undefined = post.author;
  await wp.updatePost(post.id, { type: book.slug, author });
  await wp.getTerms({ taxonomy: genre.slug, post: post.id, hideEmpty: false, perPage: 10 });
  // @ts-expect-error 查询参数只接受 SDK 的驼峰字段。
  await wp.getPosts({ per_page: 10 });
  // @ts-expect-error 文章字段与 REST 标题字段一致。
  await wp.createPost({ post_title: "Example" });
  // @ts-expect-error 文章编号使用小写 id。
  void post.ID;
}

/** 校验接口层区分文章与分类项筛选，插件可以绑定独立的命名空间。 */
export async function verifyControllers(wp: WordPress) {
  const post = wp.rest.resolve("post", "post");
  const term = wp.rest.resolve("taxonomy", "category");
  await wp.rest.list({ target: post, author: 1, orderBy: "date" });
  await wp.rest.list({ target: term, post: 1, hideEmpty: false, orderBy: "count" });
  // @ts-expect-error 分类项不接受文章作者。
  await wp.rest.list({ target: term, author: 1 });
  // @ts-expect-error 文章不接受分类项筛选条件。
  await wp.rest.list({ target: post, hideEmpty: true });
  // @ts-expect-error 分类项不能按文章发布时间排序。
  await wp.rest.list({ target: term, orderBy: "date" });
  // @ts-expect-error 不能向分类项写入文章字段。
  await wp.rest.create({ target: term, data: { name: "Category", title: "Post" } });
  const books = wp.rest.controller({ namespace: "demo/v1", route: "books", fields: { displayName: "display_name" } });
  const page = await books.page<{ /** 书名。 */ displayName: string }>({ perPage: 5 });
  return page.items[0]?.displayName;
}

/** 统一检查资源更新参数、分页类型和注册表可见性。 */
export async function verifyResourceInputs(wp: WordPress) {
  await wp.updatePost(1, { title: "Post" });
  await wp.updateTerm(2, { name: "Category" });
  // @ts-expect-error 编号必须独立传入。
  await wp.updatePost({ id: 1, title: "Post" });
  // @ts-expect-error 分类项编号不属于写入字段。
  await wp.updateTerm(2, { id: 2, name: "Category" });
  // @ts-expect-error 每次只接受一个集合标识。
  await wp.getPosts({ type: ["post"] });
  // @ts-expect-error 分类查询统一使用数值分页。
  await wp.getTerms({ perPage: "2" });
  // @ts-expect-error 索引仅供内部路由解析。
  wp.registry.getRestCandidates("posts");
}
