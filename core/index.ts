export type { RestRequester, BatchRequester } from "./contracts/client.js";
export * from "./errors/index.js";
export { normalizeBaseUrl, type RestRouteOptions } from "./rest/url.js";
export { WordPressClient, type WordPressClientOptions, type SavedClientOptions } from "./client.js";
export type {
  CommunicationOptions,
  RestRequest,
  HttpMethod,
  QueryParameters,
  QueryPrimitive,
  QueryValue,
} from "./contracts/request.js";
export type { RestResponse, ResponsePagination, ResponseType } from "./contracts/response.js";
export type {
  BatchRequestItem,
  BatchHttpMethod,
  BatchSubrequest,
  BatchOptions,
  BatchResult,
  BatchResultItem,
  BatchValidationMode,
} from "./contracts/batch.js";
export type {
  AuthenticationConfig,
  BasicAuthenticationConfig,
  BearerAuthenticationConfig,
} from "./transport/authentication.js";
export type { FetchImplementation } from "./transport/http.js";

export type { WordPressBatchSubresponse } from "./contracts/batch.js";
export { createBatchRequest, chunkBatchEntries, type BatchLimits, batchItemResponse } from "./rest/batch.js";

export * from "./accounts/index.js";
