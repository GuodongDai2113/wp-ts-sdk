# WordPress TypeScript SDK

`@jellydai/wp-ts-sdk` 是面向 Node.js 的 WordPress REST API 客户端，提供 ESM 模块和 TypeScript 类型声明。支持多站点账号、文章、页面、分类、媒体、经典菜单、站点设置、插件管理和主题查询。

## 安装

需要 Node.js 22.14 或更高版本。在使用 ESM 的项目中运行以下命令。

```sh
npm install @jellydai/wp-ts-sdk@1.0.0
```

## 读取最新文章

将 `baseUrl` 换成 WordPress 站点根地址。读取公开文章无需配置账号。

```ts
import { WordPressClient, createWordPress } from "@jellydai/wp-ts-sdk";

const client = new WordPressClient({
  /** WordPress 站点根地址，可包含子目录。 */
  baseUrl: "https://example.com",
});
const wp = createWordPress(client);
const { items, pagination } = await wp.getPosts({ perPage: 5 });
console.log(
  pagination.total,
  items.map((post) => post.title),
);
```

使用 `createAccountManager()` 管理多个站点的账号。对于自定义文章类型和分类法，可用 `registerPostType()` 和 `registerTaxonomy()` 配置路由。插件的独立接口可通过 `wp.rest.controller()` 绑定，业务扩展可通过 `wp.extend()` 复用当前客户端。

## 本地开发

```sh
npm ci
npm run verify
```

`npm run verify` 依次检查格式、ESLint 规则和类型，重新构建 SDK，再运行公开类型测试和离线测试。本机 WordPress 集成测试需单独运行。

[使用指南](https://github.com/GuodongDai2113/wp-ts-sdk/blob/v1.0.0/docs/usage.md) · [更新记录](CHANGELOG.md) · [发布流程](docs/release.md)
