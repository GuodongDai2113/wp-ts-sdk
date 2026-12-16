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

import {
  createAccountManager,
  WordPressClient,
  type Account,
  type AccountManager,
  type AccountManagerOptions,
  type CreateAccountInput,
  type UpdateAccountInput,
} from "@jellydai/wp-ts-sdk";

/** 编译验证账号管理接口与客户端共享目录，且摘要不暴露应用密码。 */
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
  return WordPressClient.fromSaved(updated.name, options);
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
