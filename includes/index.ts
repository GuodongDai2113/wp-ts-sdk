/** 汇总各模块显式声明的公共接口。 */
export { createWordPress, type WordPress, type WordPressExtension } from "./wordpress.js";
export type { WordPressContext } from "./context.js";
export * from "./models/index.js";
export * from "./registry/index.js";
export * from "./controllers/index.js";
export * from "./resources/index.js";
export * from "./native/index.js";
