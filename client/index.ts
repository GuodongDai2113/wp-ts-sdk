export type { RequestHooks, RequestEvent } from "./transport/lifecycle.js";
/** WordPress 客户端及初始化配置。 */
export { WordPressClient, type WordPressClientOptions } from "./client.js";
export type { AuthenticationConfig } from "./transport/authentication.js";

/** 请求与响应契约。 */
export type { RestRequester, BatchRequester } from "./contracts/client.js";
export type { RestRequest, QueryParameters } from "./contracts/request.js";
export type { RestResponse } from "./contracts/response.js";

/** 客户端批处理的请求、执行选项与结果契约。 */
export type { BatchRequestItem, BatchOptions, BatchResult, BatchResultItem } from "./contracts/batch.js";

export * from "./errors/index.js";
