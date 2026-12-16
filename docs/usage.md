# WordPress TypeScript SDK 使用指南

本项目提供 WordPress REST 客户端、多站点账号管理、文章与分类操作。采用 ESM，开发环境需要 Node.js 22.14 或更高版本和 npm。

## 安装 1.0.0

在使用 SDK 的项目中执行 `npm install @jellydai/wp-ts-sdk@1.0.0`。从 GitHub Release 下载压缩包后也可执行 `npm install ./jellydai-wp-ts-sdk-1.0.0.tgz`。JavaScript 示例可使用 `.mjs` 文件或在项目中设置 `"type": "module"`。

## 从源码验证

在 SDK 源码根目录执行以下命令。

```sh
npm ci
npm run verify
```

单独执行 `npm run build` 可在 `dist/` 中生成 JavaScript 和 TypeScript 类型声明。
`npm test` 会先清理并构建，再检查公开类型，使用 Node.js 自带的测试运行器验证公开入口、模拟 REST 请求及账号并发读写。测试使用临时目录和虚拟凭据，不连接真实站点。`npm run verify` 还会检查格式、Lint 和源码类型。

本机集成测试位于 `tests/integration/`。运行 `npm run test:integration` 前，需要将 `jd.local` 解析到回环地址，并在本地账号管理器中为 `http://jd.local` 配置唯一的测试账号。默认跳过写入测试。仅在可清理的测试站点上设置环境变量 `WP_TS_JD_WRITE=1`，这些用例会创建、修改并永久删除测试资源。

## 使用示例

构建后，可使用统一入口，也可按需从 `@jellydai/wp-ts-sdk/client` 导入通信客户端、从 `@jellydai/wp-ts-sdk/accounts` 导入账号管理器、从 `@jellydai/wp-ts-sdk/includes` 导入业务接口。

从本地账号创建连接时，使用根入口或 `/accounts` 提供的 `createAccountManager`。只有写入账号时才加载文件锁。

```ts
import { createAccountManager } from "@jellydai/wp-ts-sdk/accounts";
import { createWordPress } from "@jellydai/wp-ts-sdk/includes";

const accounts = createAccountManager();
const client = await accounts.createClient("my-site");
const wp = createWordPress(client);
const site = wp.extend(({ client }) => client.toJSON());
const posts = await wp.getPosts({ perPage: 10 });
```

扩展接收传给 `createWordPress()` 的同一个客户端。使用账号创建的客户端时，TypeScript 会保留 `name`、`siteUrl` 和 `batch()` 等成员。只实现 `RestRequester` 的自定义请求器也可用于普通资源操作。

每个客户端保存创建时的站点地址、名称和认证信息。修改或删除本地账号不会更新已有实例，也不会撤销服务端凭据。需要使用最新配置时，重新调用 `createClient()`。

也可以直接传入连接配置，创建不依赖本地账号的客户端。

```ts
import { WordPressClient, createWordPress } from "@jellydai/wp-ts-sdk";

const client = new WordPressClient({
  /** 替换为目标站点的根地址。 */
  baseUrl: "https://example.com",
});
const wp = createWordPress(client);
const { items, pagination } = await wp.getPosts({ perPage: 10, page: 1 });
```

## 资源与字段命名

SDK 的类和类型使用 PascalCase，方法及属性使用 camelCase。文章用 `id`、`type`、`title`、`author`、`status` 等字段，作者编号为数字。时间保留服务端返回的 ISO 8601 字符串。读取标题、摘要和正文时优先取编辑原文，缺少原文时取渲染结果。

```ts
const book = wp.registerPostType("book", { showInRest: true, restBase: "books" });
const genre = wp.registerTaxonomy("genre", book.slug, { showInRest: true, restBase: "book_genres" });

const page = await wp.getPosts({
  type: book.slug,
  perPage: 10,
  orderBy: "date",
  order: "desc",
  taxQuery: [{ taxonomy: genre.slug, terms: [2] }],
});
const terms = await wp.getTerms({ taxonomy: genre.slug, hideEmpty: false });
```

文章或分类项使用自定义命名空间时，在注册选项中指定 `restNamespace`（默认 `wp/v2`）。不同命名空间允许使用相同的 `restBase`。文章的 `taxonomies` 按分类法标识保存返回的编号列表，未返回的字段不填充默认值。

注册操作只改变本地路由映射，站点需要已提供相应端点。注册表以 `slug` 标识资源，分类法的 `types` 保存关联的文章类型。`showInRest` 和 `builtIn` 是本地路由配置。

`getPosts` 与 `getTerms` 返回单页数据和分页信息。`queryPosts` 与 `queryTerms` 还保留查询模型和规范化后的 `params`。逐条读取可使用 `iteratePosts` 或 `iterateTerms`，页码 `page` 与偏移量 `offset` 互斥。

```ts
const draft = await wp.createPost({ title: "初稿", status: "draft" });
await wp.updatePost(draft.id, { title: "修订稿", featuredMedia: 7 });
```

更新操作统一按编号和字段分开传参，例如 `wp.updateTerm(7, { taxonomy: "genre", name: "文学" })`。每次查询只接受一个字符串类型标识，`perPage` 使用 1 到 100 的整数。

SDK 会将 `perPage`、`orderBy`、`featuredMedia` 分别转换为 `per_page`、`orderby`、`featured_media`。直接使用 `client.request` 或批处理时按 REST 协议填写字段。通用 `wp.rest` 返回原始响应实体，自定义分类法标识、元数据键和插件字段保持原样。

## 为插件配置控制器

`client` 负责站点地址、认证、请求传输和重试。`controllers` 在同一客户端上绑定接口，处理方法限制、字段转换、分页和响应校验。`resources` 声明各端点的路由及功能，并提供面向业务的操作。

如果插件使用核心文章或分类项接口，使用 `registerPostType` 和 `registerTaxonomy`。调用 `wp.rest.getConfig(target).capabilities` 可以查看当前资源的层级、菜单顺序、文章形式、置顶、回收和偏移分页能力。注册表调整后，下一次操作会重新解析配置。

如果插件提供独立的 REST 命名空间，可通过 `wp.rest.controller()` 绑定。以下示例假设站点已提供 `demo/v1/books` 接口。

```ts
interface Book {
  /** 书籍编号。 */
  id: number;
  /** 书籍显示名称。 */
  displayName: string;
}

const books = wp.rest.controller({
  /** 插件命名空间。 */
  namespace: "demo/v1",
  /** 相对命名空间的集合路径。 */
  route: "books",
  /** 允许读取和提交，省略时默认只读。 */
  methods: ["GET", "POST"],
  /** 请求体和响应共用的字段名映射。 */
  fields: { displayName: "display_name" },
  /** 允许提交的 SDK 字段。 */
  writable: ["displayName"],
  /** 查询参数名称映射。 */
  queryFields: { inStock: "in_stock" },
  /** 排序字段值映射。 */
  orderFields: { displayName: "display_name" },
});

const first = await books.page<Book>({ perPage: 10, inStock: true, orderBy: "displayName" });
const detail = await books.get<Book>("7");
await books.post<Book>({ displayName: "新书名" }, "7");
```

也可直接导入 `createController(client, definition)` 复用已有请求客户端。控制器只在本地绑定端点，服务端仍负责注册路由和检查权限。

| 方法                                    | 适用的接口                           |
| --------------------------------------- | ------------------------------------ |
| `get`、`post`                           | 返回单个对象的集合、单条资源或子路径 |
| `page`、`iterate`                       | 带有效总数和总页数的分页集合         |
| `list`、`map`                           | 无分页的对象数组或按标识索引的字典   |
| `delete(id, force)`                     | 支持回收与永久删除的数字编号资源     |
| `remove(path, true, query, expectedId)` | 需要显式确认的永久删除接口           |

字段映射仅作用于顶层，未声明的扩展字段和嵌套元数据保留原名。响应同时包含映射前后的同名字段时会抛出异常。可通过 `decode` 校验业务数据或处理已知的嵌套结构。TypeScript 泛型只描述预期返回类型。上传 `FormData` 时表单本身使用服务端字段名。

批处理确认函数抛出异常时，该项标记为 `unknown`，同一批次内其他已收到的响应仍会处理，后续未发送的分块标记为 `notExecuted`。再次写入前应先核查服务端结果。
