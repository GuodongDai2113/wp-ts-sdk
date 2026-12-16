# 更新记录

## [Unreleased]

- **不兼容变更**　账号管理改用 `createAccountManager()` 的 `create/get/list/update/remove`，移除公开的 `ConfigStore`、旧查询工具、分页和 `passwordSet`。原有账号目录、文件格式和密钥继续沿用。
- **不兼容变更**　`WordPressClient.fromSaved({ client, siteUrl }, context)` 改为 `WordPressClient.fromSaved(client, { siteUrl, directory, communication, fetchImplementation })`。旧选项 `accountDirectory`、`fetchImpl` 分别改名为 `directory`、`fetchImplementation`。

## [0.1.0]

- 提供 ESM 客户端、类型声明、多站点账号管理和跨进程写入锁。
- 支持文章、页面、分类、元数据、媒体、经典菜单、站点设置、插件管理和主题查询。
- 提供按站点隔离的扩展接口和异步集合遍历，远程对象保留缺失字段语义。
- 增加 ESLint、Prettier、公开类型测试、持续集成和版本标签发布流程。
