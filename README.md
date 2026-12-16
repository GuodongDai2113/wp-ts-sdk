# WordPress TypeScript SDK

面向 Node.js 的 WordPress REST 客户端，支持多站点账号、文章、页面、分类、媒体、经典菜单、站点设置、插件管理和主题查询。业务扩展通过 `wp.extend()` 接入。

## 快速开始

使用 Node.js 22.14+ 和 npm。在源码目录运行 `npm ci` 和 `npm run build`。其他项目可用 `npm install ./jellydai-wp-ts-sdk-0.1.0.tgz` 安装发布包。

```ts
import { WordPressClient, createWordPress } from "@jellydai/wp-ts-sdk";

const wp = createWordPress(new WordPressClient({ baseUrl: "https://example.com" }));
const { items } = await wp.get_posts({ posts_per_page: 5 });
console.log(items.map((post) => post.post_title));
```

## 开发与发布

- `npm run lint` 检查代码，`npm run lint:fix` 自动修复可处理的问题。
- `npm run format:check` 检查格式，`npm run format` 统一格式。
- `npm run verify` 执行格式、Lint、类型、构建和测试检查。
- `npm run release:prepare` 验证并在 `release/` 生成发布包、校验文件和说明。

[使用指南](docs/usage.md) · [更新记录](CHANGELOG.md) · [发布流程](docs/release.md)
