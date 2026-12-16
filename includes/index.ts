/** 统一导出 WordPress 核心对象、注册配置与查询模型。 */
export * from "./models/post.js";
export * from "./registry/post-type.js";
export * from "./models/post-query.js";
export * from "./models/term.js";
export * from "./registry/taxonomy.js";
export * from "./models/term-query.js";
export * from "./models/tax-query.js";
export * from "./registry/object-type.js";
export * from "./registry/index.js";
export * from "./wordpress.js";
export * from "./rest/entities.js";
export type { PostQueryArgs, TermQueryArgs } from "./rest/read/query-adapter.js";
export type {
  PostWriteFields,
  PostUpdateFields,
  TermWriteFields,
  TermUpdateFields,
} from "./rest/write/write-fields.js";

/** 站点 REST 操作与公共输入、输出类型。 */
export * from "./rest/index.js";
export * from "./resources/media.js";
export * from "./resources/meta.js";
export * from "./resources/software.js";
export * from "./resources/site.js";
export * from "./resources/menu.js";
export type { ReadContext, CollectionArgs } from "./rest/endpoints.js";
