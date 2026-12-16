# 发布流程

发布目标为 GitHub Releases。保留 `private: true`，不上传 npm registry。

1. 首版使用已有的 `0.1.0`。后续按改动运行 `npm version patch --no-git-tag-version`，也可选择 `minor` 或 `major`。
2. 将 [更新记录](../CHANGELOG.md) 中的待发布内容移入对应的 `## [x.y.z]` 标题下，同步 README 安装示例。
3. 运行 `npm ci` 和 `npm run release:prepare`，检查 `release/` 内的压缩包、SHA256SUMS 和 notes.md。
4. 将版本变更合入 main。确认 CI 通过，在该提交上创建并推送与包版本相同的标签。

```sh
git tag -a v0.1.0 -m "wp-ts 0.1.0"
git push origin v0.1.0
```

推送标签会触发 Linux 和 Windows 验证。工作流核对版本和更新记录，重新打包并校验 SHA-256，再创建 GitHub Release。已发布版本不覆盖，修复后使用新版本号。
