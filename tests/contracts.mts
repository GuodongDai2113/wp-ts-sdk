import { createWordPress, type Post, type Term } from "@jellydai/wp-ts-sdk/includes";
import { WordPressClient } from "@jellydai/wp-ts-sdk/client";
import type { RestResponse, User, Revision } from "@jellydai/wp-ts-sdk";

/** 仅供 TypeScript 编译检查。下列故意违反接口约束的调用不得实际执行。 */
export async function checkContracts() {
  const client = new WordPressClient({ baseUrl: "https://sdk.invalid" });
  const wp = createWordPress(client);
  const post: Promise<Post> = wp.getPost(2);
  const terms: AsyncIterable<Term> = wp.iterateTerms();
  const user: Promise<User> = wp.getCurrentUser("edit");
  const revisions: AsyncIterable<Revision> = wp.iteratePageRevisions(7);
  const revision: Promise<Revision> = wp.getPostRevision(42, 108, { context: "edit" });
  // @ts-expect-error 密码仅允许写入，读取用户时不可访问。
  void (await user).password;
  // @ts-expect-error 创建用户必须提供初始密码。
  wp.createUser({ username: "test", email: "test@example.org" });
  // @ts-expect-error 永久删除用户时必须指定内容归属。
  wp.deleteUser(8, { force: true });
  // @ts-expect-error 文章修订查询不能切换到自定义文章类型。
  wp.getPostRevisions(1, { type: "book" });
  // @ts-expect-error 页面修订的父级类型由接口固定。
  wp.getPageRevisions(1, { type: "post" });
  // @ts-expect-error 修订不支持移入回收站。
  wp.deletePageRevision(7, 93, { force: false });
  const response: Promise<RestResponse<{ id: number }>> = wp.extend(({ client }) =>
    client.request<{ id: number }>({ method: "GET", path: "demo/v1" }),
  );
  // @ts-expect-error 文章编号必须是数字。
  wp.getPost("2");
  // @ts-expect-error 永久删除菜单必须显式传入 true。
  wp.deleteMenu(1, false);
  // @ts-expect-error 更新文章时应使用 featuredMedia，由 SDK 转换为 REST 字段名。
  wp.updatePost(1, { featured_media: 2 });
  return { post, terms, response, user, revisions, revision };
}

/** 对公开包声明进行编译期检查，所有写操作均不会实际执行。 */
export async function checkNativeContracts(client: WordPressClient) {
  const api = createWordPress(client).native;
  const comments = await api.comments.list({ post: 5, _fields: ["id", "author_name"], _embed: true });
  const author: string | undefined = comments.data[0]?.author_name;
  const block = await api.blockTypes.get("core/image");
  const dynamic: boolean | undefined = block.data.is_dynamic;
  const archive: Uint8Array = (await api.exportSite()).data;
  const created = await api.applicationPasswords("me").create("demo");
  const secret: string | undefined = created.data.password;
  const password = await api.applicationPasswords(5).get("credential-id");
  // @ts-expect-error 读取已有应用密码不会返回明文。
  void password.data.password;
  // @ts-expect-error 模板编号是主题和别名组成的字符串。
  api.templates.get(42);
  // @ts-expect-error 删除所有应用密码必须显式确认。
  api.applicationPasswords("me").deleteAll();
  // @ts-expect-error 评论所属文章必须使用整数编号。
  api.comments.create({ post: "example" });
  // @ts-expect-error 全局样式的历史版本仅供读取。
  api.globalStyles.revisions(3).delete(4, true);
  // @ts-expect-error 原生主题控制器只提供查询接口。
  api.themes.update("theme", {});
  // @ts-expect-error 自动保存不支持手动删除。
  api.pages.autosaves(1).delete(2);
  // @ts-expect-error 只有声明的能力调用方法可用。
  api.abilities.run("demo/example", "PATCH");
  return { author, dynamic, archive, secret };
}

/** 验证发布入口暴露的字段类型、创建必填项和更新限制。只进行编译，不发送请求。 */
export async function checkResourceTypes(client: WordPressClient) {
  const api = createWordPress(client).native;
  const schema = await api.discovery.schema("wp/v2/posts");
  const fieldType: string | string[] | undefined = schema.data.schema?.properties?.title?.type;
  interface BookFields {
    isbn: string;
  }
  const catalog = api.postType<{ id: number }, BookFields>("books");
  catalog.create({ isbn: "123" });
  api.terms<{ id: number }, BookFields>("genres").update(1, { isbn: "123" });
  const visible = (await api.posts.get(1, { context: "view", _fields: ["title", "id"] })).data;
  void visible.title?.rendered;
  // @ts-expect-error 公开上下文不返回编辑原文。
  void visible.title?.raw;
  // @ts-expect-error 字段投影不包含作者。
  void visible.author;
  const selected = await api.posts.all({ _fields: ["title"], context: "edit" });
  void selected[0].title?.raw;
  // @ts-expect-error 字段投影不包含编号。
  void selected[0].id;
  // @ts-expect-error 嵌入上下文没有文章正文。
  void (await api.posts.list({ context: "embed" })).data[0].content;
  const books = api.postType<{ id: number; isbn: string }, { isbn: string }>("books", "library/v1");
  const isbn: string = (await books.get(1)).data.isbn;
  // @ts-expect-error 自定义资源沿用调用方声明的写入约束。
  books.create({ isbn: 42 });
  const post = await api.posts.get(1);
  const rendered: string | undefined = post.data.title?.rendered;
  const featured: number | undefined = post.data.featured_media;
  const termIds: number[] | undefined = post.data.categories;
  const templateId: string | undefined = (await api.templates.get("theme//single")).data.id;
  const attachment = await api.media.get(1);
  const thumbnail: string | undefined = attachment.data.media_details?.sizes?.thumbnail?.source_url;
  const settings = await api.settings.get();
  const count: number | undefined = settings.data.posts_per_page;
  const { data: user } = await api.users.get("me");
  const roles: string[] | undefined = user.roles;
  const isBlockTheme: boolean | undefined = (await api.themes.get("theme")).data.is_block_theme;
  const label: string | undefined = (await api.abilities.get("core/get-site-info")).data.label;
  const userCreate: import("@jellydai/wp-ts-sdk/includes").NativeUserCreate = {
    username: "example",
    email: "user@example.org",
    password: "example",
  };
  api.users.create(userCreate);
  api.users.update(7, { name: "Editor" });
  api.posts.create({ title: "Title", content: { raw: "<p>Test</p>" }, categories: [1], sticky: false });
  api.posts.list({ categories: { terms: [2], operator: "AND" }, author: [1, 2], _embed: ["author"] });
  api.media.create(new FormData());
  api.media.create({ url: "https://example.org/image.png" });
  api.templates.create({ slug: "single", content: "<!-- wp:post-title /-->" });
  api.templates.update("theme//single", { title: "Example" });
  api.plugins.update("demo/demo", { status: "inactive" });
  api.fontFamilies.create({ font_family_settings: { slug: "demo", name: "Demo", fontFamily: "Demo" } });
  api.users.delete(7, { force: true, reassign: 8 });
  // @ts-expect-error 用户密码只可写入。
  void user.password;
  // @ts-expect-error 创建用户必须提供邮箱和密码。
  api.users.create({ username: "test" });
  // @ts-expect-error 登录名无法通过用户更新接口更改。
  api.users.update(7, { username: "changed" });
  // @ts-expect-error 删除用户时必须处理其内容。
  api.users.delete(7, { force: true });
  // @ts-expect-error 作者筛选必须使用数字编号。
  api.posts.list({ author: ["editor"] });
  // @ts-expect-error 原生字段使用下划线命名。
  api.posts.update(1, { featuredMedia: 2 });
  // @ts-expect-error 分类字段是编号数组。
  api.posts.create({ categories: ["news"] });
  // @ts-expect-error 文章编号为只读字段。
  api.posts.update(1, { id: 2 });
  // @ts-expect-error 模板创建时必须指定别名。
  api.templates.create({ title: "Single" });
  // @ts-expect-error 插件安装时需要别名。
  api.plugins.create({ status: "active" });
  // @ts-expect-error 媒体需要表单文件或远程地址。
  api.media.create({ title: "No file" });
  // @ts-expect-error 新分类必须包含名称。
  api.categories.create({ parent: 1 });
  // @ts-expect-error 标签不支持父级。
  api.tags.update(2, { parent: 1 });
  // @ts-expect-error 主题样式修订仅支持查询。
  api.globalStyles.revisions(2).create({});
  // @ts-expect-error 实体操作查询需要种类和名称。
  api.entityActions({ kind: "postType" });
  // @ts-expect-error 字体家族设置不能省略字体名称。
  api.fontFamilies.create({ font_family_settings: { slug: "demo", name: "Demo" } });
  return { fieldType, isbn, rendered, featured, termIds, templateId, thumbnail, count, roles, isBlockTheme, label };
}
