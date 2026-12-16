import type { WordPress, SiteSettings, PluginStatus, MenuItem, MediaItem, WP_Post } from "@jellydai/wp-ts-sdk";

/** 模拟外部 TypeScript 项目的调用方式，只编译声明，不执行任何站点操作。 */
export async function verifyPublicApi(wp: WordPress, status: PluginStatus) {
  const settings: SiteSettings = { show_on_front: "page", page_on_front: 8 };
  await wp.update_site_settings(settings);
  const pages: WP_Post[] = (await wp.get_pages({ post_parent: 0, orderby: "menu_order" })).items;
  const entry: MenuItem = await wp.create_menu_item({ menus: 1, type: "post_type", object: "page", object_id: 8 });
  const file: MediaItem = await wp.edit_media(4, "https://example.invalid/file.jpg", [
    { type: "rotate", args: { angle: 90 } },
  ]);
  const plugins = await wp.get_plugins({ status });
  const themes = await wp.get_themes("active");
  const definitions = await wp.get_remote_taxonomies("post");
  const posts = await wp.get_posts({
    tax_query: {
      relation: "OR",
      clauses: [
        { taxonomy: "category", operator: "AND", terms: [1, 2] },
        { taxonomy: "post_tag", operator: "NOT IN", terms: [3] },
      ],
    },
  });
  // @ts-expect-error 永久删除必须传入明确确认。
  await wp.delete_plugin("example/main");
  // @ts-expect-error 页面不允许设置文章置顶。
  await wp.update_page(1, { sticky: true });
  // @ts-expect-error 主题不支持网络启用状态。
  await wp.get_themes("network-active");
  return { pages, entry, file, plugins, themes, definitions, posts };
}

import { ClientError, type WordPressClient } from "@jellydai/wp-ts-sdk/client";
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
  await client.batch([{ id: "write", request: { method: "PATCH", path: "wp/v2/posts/1", body: { title: "示例" } } }], {
    maxItems: 1,
  });
  // @ts-expect-error WordPress 批处理不接受读取请求。
  await client.batch([{ id: "read", request: { method: "GET", path: "wp/v2/posts" } }]);
  // @ts-expect-error 子请求不得独立配置超时。
  await client.batch([{ id: "write", request: { method: "POST", path: "wp/v2/posts", timeoutMs: 100 } }]);
}

/** 仅验证公开声明中的永久删除快照和回收响应类型，不执行删除。 */
export async function verifyDeletionTypes(wp: WordPress) {
  const term = await wp.wp_delete_term(7);
  const id: number | undefined = term.previous.id;
  const post = await wp.rest.delete({ target: wp.rest.resolve("post", "post"), id: 7, force: true });
  const deleted: true = post.deleted;
  const media = await wp.delete_media(7);
  const mediaId: number = media.deleted ? media.previous.id : media.id;
  return { id, deleted, mediaId };
}

/** 校验附件尺寸、上传选项及经典菜单排序在公开入口的声明。 */
export async function verifyMediaMenu(wp: WordPress, blob: Blob) {
  const uploaded = await wp.upload_media(blob, "example.png", { generate_sub_sizes: false, convert_format: false });
  const processed = await wp.create_media_subsizes(uploaded.id);
  const thumbnail: string | undefined = processed.media_details?.sizes?.thumbnail?.source_url;
  const missing: string[] | undefined = processed.missing_image_sizes;
  const items = wp.iterate_menu_items({ menus: 1, include: [4, 5], orderby: "include", order: "asc" });
  // @ts-expect-error 上传策略不能用于附件更新。
  await wp.update_media(uploaded.id, { generate_sub_sizes: true });
  return { thumbnail, missing, items };
}

/** 验证公开异常类型和批处理失败项共享客户端异常基类。 */
export function verifyClientError(
  item: import("@jellydai/wp-ts-sdk/client").BatchResultItem,
  options: import("@jellydai/wp-ts-sdk/client").ClientErrorOptions,
): import("@jellydai/wp-ts-sdk").ClientError {
  return item.state === "failed" ? item.error : new ClientError("测试", options);
}
