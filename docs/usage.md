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

构建后，可使用统一入口，也可按需从 `@jellydai/wp-ts-sdk/client` 导入通信客户端、从 `@jellydai/wp-ts-sdk/accounts` 导入账号管理器、从 `@jellydai/wp-ts-sdk/includes` 导入业务接口。

从本地账号创建连接时，使用根入口或 `/accounts` 提供的 `createAccountManager`。只有写入账号时才加载文件锁。

```ts
import { createAccountManager } from "@jellydai/wp-ts-sdk/accounts";

const accounts = createAccountManager();
const client = await accounts.createClient("my-site");
```

每个客户端保存创建时的站点地址、名称和认证信息。修改或删除本地账号不会更新已有实例，也不会撤销服务端凭据。需要使用最新配置时，重新调用 `createClient()`。

也可以直接传入连接配置，创建不依赖本地账号的客户端。

```ts
import { WordPressClient, createWordPress } from "@jellydai/wp-ts-sdk";

const client = new WordPressClient({
  /** 替换为目标站点的根地址。 */
  baseUrl: "https://example.com",
});
const wp = createWordPress(client);
const { items, pagination } = await wp.get_posts({ posts_per_page: 10, paged: 1 });
```