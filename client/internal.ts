/** 供账号管理模块校验并规范化站点地址。 */
export { normalizeBaseUrl } from "./rest/url.js";

/** 供业务层构造查询参数和处理批量子响应。 */
export type { QueryValue } from "./contracts/request.js";
export type { WordPressBatchSubresponse } from "./contracts/batch.js";
export { batchItemResponse, chunkBatchEntries, type BatchLimits } from "./rest/batch.js";
