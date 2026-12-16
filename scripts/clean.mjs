import { rm } from "node:fs/promises";

// 固定清理本项目的编译目录，避免已删除模块的脚本和类型声明进入发布包。
await rm(new URL("../dist/", import.meta.url), {
  /** 连同各子模块的编译产物一起清理。 */
  recursive: true,
  /** 首次构建时允许目录不存在。 */
  force: true,
});
