# WordPress TypeScript SDK 使用指南

本项目提供 WordPress REST 客户端、多站点账号管理、文章与分类操作。采用 ESM，开发环境需要 Node.js 22.14 或更高版本和 npm。

## 安装与验证

在项目根目录执行以下命令。

```sh
npm ci
npm run typecheck
npm test
```

单独执行 `npm run build` 可在 `dist/` 中生成 JavaScript 和 TypeScript 类型声明。
`npm test` 会先构建，再使用 Node.js 自带的测试运行器验证公开入口、模拟 REST 请求及账号并发读写。测试使用临时目录和虚拟凭据，不连接真实站点。

## 使用示例

构建后，可在项目内的 ESM 脚本中使用统一入口，也可分别从 `@jellydai/wp-ts-sdk/core` 和 `@jellydai/wp-ts-sdk/includes` 导入。

```ts
import { WordPressClient, createWordPress } from "@jellydai/wp-ts-sdk";

const client = new WordPressClient({
  /** 替换为目标站点的根地址。 */
  baseUrl: "https://example.com",
});
const wp = createWordPress(client);
const { items, pagination } = await wp.get_posts({ posts_per_page: 10, paged: 1 });
```

## 账号并发写入

同一账号目录下的新增、编辑和删除共用 `accounts.json.lock` 目录锁。获取锁后重新读取账号文件，在锁内初始化密钥、校验变更并原子替换 `accounts.json`。只读查询无需加锁。账号文件格式和原有密钥保持兼容。

持锁进程定时续期。锁超过 10 秒未续期后，后续写入可回收该锁。等待超过重试上限会报错。请确保所有写入进程都使用支持此锁的版本，避免手工删除活动锁或长时间挂起持锁进程。

## 站点扩展

SDK 不内置业务插件的字段、类型或路径。可信宿主可以调用 `wp.extend()` 注册站点类型，返回独立的业务接口。每次 `createWordPress(client)` 默认建立独立注册表，显式传入同一注册表时才共享定义。扩展拥有当前站点的请求权限，请勿执行前端传入的代码。

```ts
const books = wp.extend(({ registry, client }) => {
  registry.register_post_type("book", { show_in_rest: true, rest_base: "books" });
  registry.register_taxonomy("genre", "book", { show_in_rest: true, rest_base: "genres" });
  return {
    /** 示例扩展通过自定义命名空间读取业务配置。 */
    async settings() {
      return (await client.request({ method: "GET", path: "example/v1/settings" })).data;
    },
  };
});
```

注册表只描述已有的远程资源。通用资源使用 `wp/v2`，其他接口由扩展使用 `client.request()` 适配。

## 元数据和远程字段

```ts
const rating = await wp.get_post_meta(7, "rating", "book", "edit");
await wp.update_post_meta(7, "rating", 0, "book");
const visible = await wp.get_term_meta(3, undefined, "genre");
await wp.update_term_meta(3, "label", "历史", "genre");
```

省略键名可读取整组公开的元数据。返回值取决于站点的字段注册、上下文和权限。未返回的键为 `undefined`。更新仅发送指定键并返回服务端资源响应。多个键可通过 `wp_update_post` 或 `wp_update_term` 的 `meta_input` 一次提交。按 [WordPress 元数据更新规则](https://developer.wordpress.org/reference/classes/wp_rest_meta_fields/update_value/)，`delete_post_meta` 和 `delete_term_meta` 发送 `null` 请求重置，后续读取可能得到注册的默认值。多值字段传空数组也可能清空数据。

**类型兼容性变化**　远程文章与分类项的非编号字段改为可选。缺失值保持 `undefined`，明确的零、空字符串和布尔值会保留。类型或分类法可由请求端点补全。直接构造本地对象保留原有默认值。通过 `entity.meta` 读取公开元数据，通过 `entity.rest_fields` 访问含自定义字段的原始响应。后者不会出现在 `to_array()` 或默认 JSON 中。向前端发送对象时请按需选取字段。

## 分页与遍历

```ts
const second = await wp.get_terms({ taxonomy: "category", number: 20, paged: 2 });
for await (const term of wp.iterate_terms({ offset: 5, number: 50, hide_empty: false })) {
  console.log(term.term_id, term.name);
}
```

分类项的 `paged` 从 1 开始，`offset` 从 0 开始，二者互斥。每页 1 到 100 项。`iterate_posts`、`iterate_terms`、`iterate_media` 和 `rest.iterate` 均按需请求，支持提前退出。遍历期间数据发生变化可能导致重复或遗漏，批量删除前建议先收集编号。

## 媒体库

```ts
import { readFile } from "node:fs/promises";

const image = new Blob([await readFile("cover.jpg")], { type: "image/jpeg" });
const attachment = await wp.upload_media(image, "cover.jpg", { alt_text: "封面", post: 7 });
await wp.wp_update_post({ ID: 7, featured_media: attachment.id });
```

通过 `get_media(id)`、`get_media_items({ media_type: "image", page: 1 })` 和 `update_media(id, { caption: "说明" })` 管理附件。上传时的 `post` 表示所属文章，设置特色图片是单独操作。`get_post(id, "attachment")` 可获得文章模型。按 [WordPress 媒体接口](https://developer.wordpress.org/rest-api/reference/media/)，`delete_media(id)` 默认请求回收，站点不支持时会返回错误。只有 `delete_media(id, true)` 请求永久删除。

## 本地账号配置

`createAccountManager()` 管理本机的站点连接配置。增删改查均不访问远程站点，也不会修改 WordPress 用户。默认目录沿用系统用户配置目录下的 `wp-api`。需要隔离配置时，将相同的 `{ directory }` 传给管理器和 `WordPressClient.fromSaved()`。

```ts
import { createAccountManager, WordPressClient } from "@jellydai/wp-ts-sdk";

const accounts = createAccountManager();
const saved = await accounts.create({
  /** 本地连接名称。 */
  name: "main",
  /** 站点根地址。 */
  siteUrl: "https://example.com",
  /** WordPress 登录名。 */
  username: "editor",
  /** 由宿主安全获取应用密码。 */
  appPassword: process.env.WP_APP_PASSWORD ?? "",
});
const detail = await accounts.get(saved.name);
const all = await accounts.list();
const connection = await WordPressClient.fromSaved(saved.name);
```

`create()` 拒绝重名，`get()` 未找到时返回 `null`，`list()` 按名称升序返回。摘要只含 `name`、`siteUrl`、`username`。搜索和分页由调用方处理。

使用 `update(name, patch)` 局部更新，改名可省略密码，切换站点或用户名需要提供新应用密码。`remove(name)` 只删除本地配置。已有账号的密钥丢失时仍可查看摘要，恢复原始 `accounts.key` 后才能写入或建立连接。

`WordPressClient.fromSaved(name, options)` 支持用 `siteUrl` 临时覆盖同源路径，并可传入 `communication` 和 `fetchImplementation`。跨源地址会被拒绝。

## WordPress 7.2 核心资源

以下接口按本机 WordPress 7.2 的 `wp-includes/rest-api/endpoints` 控制器实现。使用已授权的客户端创建 `wp`，由站点校验每个请求的权限。示例中的写入会改变目标站点。SDK 不会自动安装扩展、提升权限或在请求失败后改用永久删除。

| 资源     | 读取和遍历                                                                          | 写入                                                                                  |
| -------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 媒体     | `get_media`、`get_media_items`、`iterate_media`                                     | `upload_media`、`update_media`、`edit_media`、`create_media_subsizes`、`delete_media` |
| 经典菜单 | `get_menus`、`get_menu`、`iterate_menus`、`get_menu_locations`、`get_menu_location` | `create_menu`、`update_menu`、`delete_menu`                                           |
| 菜单项   | `get_menu_items`、`get_menu_item`、`iterate_menu_items`                             | `create_menu_item`、`update_menu_item`、`delete_menu_item`                            |
| 页面     | `get_page`、`get_pages`、`iterate_pages`                                            | `create_page`、`update_page`、`delete_page`                                           |
| 文章     | `get_post`、`get_posts`、`query_posts`、`iterate_posts`                             | `wp_insert_post`、`wp_update_post`、`wp_delete_post`                                  |
| 站点设置 | `get_site_settings`                                                                 | `update_site_settings`                                                                |
| 分类项   | `get_term`、`get_terms`、`query_terms`、`iterate_terms`                             | `wp_insert_term`、`wp_update_term`、`wp_delete_term`                                  |
| 插件     | `get_plugins`、`get_plugin`                                                         | `install_plugin`、`update_plugin_status`、`delete_plugin`                             |
| 主题     | `get_themes`、`get_theme`、`get_active_theme`                                       | 本机核心仅注册读取路由                                                                |

### 页面、文章与分类法

```ts
const pages = await wp.get_pages({ post_parent: 0, orderby: "menu_order", order: "ASC", context: "edit" });
const articles = await wp.get_posts({
  /** 以修改时间限制同步范围。 */
  modified_after: "2026-01-01T00:00:00Z",
  /** 忽略置顶造成的排序变化。 */
  ignore_sticky_posts: true,
  /** 匹配同时包含两个分类的文章，或者排除指定标签的文章。 */
  tax_query: {
    relation: "OR",
    clauses: [
      { taxonomy: "category", terms: [2, 3], operator: "AND", include_children: false },
      { taxonomy: "post_tag", terms: [9], operator: "NOT IN" },
    ],
  },
});
const taxonomies = await wp.get_remote_taxonomies("post");
const category = await wp.get_remote_taxonomy("category");
```

- 普通文章、页面与分类项列表支持 `context: "edit"`。文章及页面可以按 `after`、`before`、`modified_after`、`modified_before` 过滤。分页时选择 `paged` 或 `offset` 之一。
- `create_page({ post_title: "介绍", post_status: "draft" })` 创建草稿。用 `update_page(id, { template: "", menu_order: 0 })` 恢复默认模板并修改页面顺序。普通文章还可以写入 `sticky` 和 `format`。
- 分类筛选支持 `category__not_in`、`tag__not_in` 和按编号构造的单层 `tax_query`。同一分类法最多各有一组包含和排除条件。嵌套组无法无损映射。使用 OR 时将所有条件放在同一组。层级分类的 `include_children` 默认沿用查询模型的 true。
- `get_remote_post_types()`、`get_remote_post_type(name)`、`get_remote_taxonomies(type?)`、`get_remote_taxonomy(name)`、`get_post_statuses()` 和 `get_post_status(name)` 直接从站点读取定义。集合以标识为键，读取不会修改本地注册表。自定义类型的适配由宿主扩展负责。

### 经典菜单与位置

```ts
const locations = await wp.get_menu_locations();
const menu = await wp.create_menu({ name: "页脚导航", auto_add: false });
await wp.create_menu_item({ menus: menu.id, type: "post_type", object: "page", object_id: 8 });
await wp.create_menu_item({ menus: menu.id, type: "custom", title: "帮助", url: "https://example.com/help" });
for await (const link of wp.iterate_menu_items({ menus: menu.id })) {
  console.log(link.id, link.parent, link.menu_order);
}
```

通过 `update_menu(id, { locations: ["footer"] })` 设置完整位置列表，位置名称来自当前主题。提交空数组会解除该菜单全部位置，重新分配可能替换该位置原有的菜单。菜单项的 `parent` 指向父菜单项。核心没有经典菜单回收站，`delete_menu(id, true)` 和 `delete_menu_item(id, true)` 均为永久删除。

### 媒体处理

```ts
const images = await wp.get_media_items({ media_type: ["image"], orderby: "modified", order: "desc" });
const original = await wp.get_media(4);
if (original.source_url) {
  const edited = await wp.edit_media(original.id, original.source_url, [
    { type: "rotate", args: { angle: 90 } },
    { type: "crop", args: { left: 10, top: 10, width: 80, height: 80 } },
  ]);
  console.log(edited.id);
}
```

编辑按数组顺序执行并创建新附件。角度按顺时针计算，裁剪使用百分比。翻转参数为 `{ type: "flip", args: { flip: { horizontal: true, vertical: false } } }`。`create_media_subsizes(id)` 为原附件补生成缺失尺寸。文件类型及图像处理能力取决于站点环境。

### 设置、插件与主题

- 读取设置需要 `manage_options`。使用 `update_site_settings({ title: "新标题", use_smilies: false })` 只提交变更的字段。核心写入接口拒绝空对象、未知字段和 null。扩展设置可在可信的 `wp.extend` 内经 `client.request` 适配。管理员邮箱和安装地址等选项可能受多站点配置限制。
- 插件与主题集合直接返回数组，无须分页。`get_plugins({ search: "example", status: "inactive" })` 查询插件，`get_themes("active")` 查询已启用的主题。主题详情使用 `stylesheet`，插件详情使用返回的 `plugin` 标识，例如 `example/main`，不带 .php 后缀。
- `install_plugin("example")` 从 WordPress.org 按别名安装，默认停用。用 `update_plugin_status("example/main", "active")` 切换状态，网络启用 `network-active` 取决于多站点权限。删除已停用插件需显式调用 `delete_plugin("example/main", true)`，不会自动停用。核心接口不提供插件版本升级或主题写入。

### 测试范围

`npm test` 先构建，再用 `tests/public-api.mts` 从包入口检查类型声明，最后运行离线回归测试。测试模拟 HTTP 响应，不会实际修改站点或安装软件。
