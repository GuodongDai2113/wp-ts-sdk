# 发布流程

GitHub Actions 在推送版本标签后创建 GitHub Release。npm 需要单独发布，包名为 `@jellydai/wp-ts-sdk`，访问权限为公开。以下命令以 1.0.0 为例。

## 1. 准备版本

在 `main` 分支核对待发布改动和远程仓库。执行 `npm ci`，再用 `npm version 1.0.0 --no-git-tag-version` 同步清单与锁文件。更新 README、使用指南和 [更新记录](../CHANGELOG.md)，确保有对应的 `## [1.0.0]` 标题。

```sh
npm run release:prepare
npm publish ./release/jellydai-wp-ts-sdk-1.0.0.tgz --access public --dry-run
```

检查打包清单、`release/notes.md` 和 `release/SHA256SUMS`。构建会先清空 `dist/`。发布包应包含四个公开入口及类型声明，排除测试、账号数据和开发脚本。

## 2. 推送发布提交和标签

暂存并检查源码、测试、文档和版本文件，提交后推送主分支。

```sh
git diff --cached --check
git commit -m "release: 发布 WordPress TypeScript SDK 1.0.0"
git push -u origin main
```

确认 [CI](https://github.com/GuodongDai2113/wp-ts-sdk/actions/workflows/ci.yml) 通过后，在已验证的提交上创建附注标签。

```sh
git tag -a v1.0.0 -m "wp-ts-sdk 1.0.0"
git push origin v1.0.0
```

[发布工作流](https://github.com/GuodongDai2113/wp-ts-sdk/actions/workflows/release.yml) 在 Linux 和 Windows 上重新验证，核对标签、包版本及更新记录，构建并校验压缩包后创建 GitHub Release。

## 3. 发布到 npm

从对应的 GitHub Release 下载压缩包和 SHA256SUMS 到同一个空目录，在该目录校验后发布同一份文件。PowerShell 可用 `Get-FileHash .\jellydai-wp-ts-sdk-1.0.0.tgz -Algorithm SHA256` 对照校验文件，Linux 可用 `sha256sum --check SHA256SUMS`。

```sh
npm whoami
npm publish ./jellydai-wp-ts-sdk-1.0.0.tgz --access public
npm view @jellydai/wp-ts-sdk@1.0.0 version dist.integrity
```

使用有权发布 `@jellydai` 的账号，必要时执行 `npm login`。核对注册表版本和发布输出中的完整性摘要。已发布版本不覆盖，修复后使用新版本号。
