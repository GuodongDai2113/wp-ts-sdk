/** 控制器公共入口，只公开接口工厂、批处理操作和调用方使用的类型。 */
export { createController } from "./core/controller.js";
export type { ControllerDefinition } from "./core/controller.js";
export type { ControllerQuery, ReadContext, CollectionArgs } from "./core/query.js";
export type { FieldMap } from "./core/codec.js";
export type { Pagination, ListResult, DeletionReceipt, DeleteResult } from "./core/response.js";

/** 批量请求与子请求结果。 */
export { executeWordPressBatch, normalizeWordPressBatchError } from "./core/batch.js";
export type {
  BatchLimits,
  WordPressBatchSubresponse,
  BatchExecutionOutcome,
  BatchExecutionState,
  WordPressBatchRequest,
  WordPressBatchError,
} from "./core/batch.js";

/** 文章与分类项的统一操作入口、配置和输入类型。 */
export { createWordPressRest } from "./content/rest.js";
export type { WordPressRest } from "./content/rest.js";
export type {
  ResourceType,
  PostTarget,
  TermTarget,
  ResourceTarget,
  ResourceCapabilities,
  PostConfig,
  TermConfig,
  ResourceConfig,
  ResourceSource,
  ResourceEntity,
} from "./contracts/resource.js";
export type {
  PostExclusiveFields,
  PostListInput,
  TermListInput,
  ResourceListInput,
  GetInput,
} from "./contracts/query.js";
export type {
  PostBody,
  TermBody,
  ResourceBodyInput,
  CreateInput,
  UpdateInput,
  DeleteInput,
} from "./contracts/mutation.js";
