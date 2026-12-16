/** 仅供 SDK 内部资源模块使用，避免将校验器和路由辅助函数暴露给调用方。 */
export { slug, contextQuery, checkedFields } from "./core/validation.js";
export { fieldCodec } from "./core/codec.js";
export { iterateCollection, preparePagination } from "./core/pagination.js";
export { postTarget, termTarget } from "./content/resolver.js";
