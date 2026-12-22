import type { ClientError } from "../errors/client-error.js";
import type { RestRequest } from "./request.js";
import type { RestResponse } from "./response.js";

/** WordPress 原生批处理支持的写入方法。 */
export type BatchHttpMethod = "POST" | "PUT" | "PATCH" | "DELETE";

/** 子请求只携带独立的业务参数，传输选项由整批共享。 */
export interface BatchSubrequest<TBody = Record<string, unknown>> extends Pick<
  RestRequest<TBody>,
  "path" | "query" | "headers" | "authenticated" | "body"
> {
  /** 由 WordPress 批处理协议限定的请求方法。 */
  method: BatchHttpMethod;
  /** 子请求仅支持 JSON 对象。 */
  bodyFormat?: "json";
}

/** 单个批量请求项。 */
export interface BatchRequestItem<TBody = Record<string, unknown>> {
  /** 调用方用于关联结果的唯一标识。 */
  id: string;
  /** 子请求只支持 JSON 对象体；认证模式必须一致，超时等传输选项统一在 BatchOptions 配置。 */
  request: BatchSubrequest<TBody>;
}

/** 成功批量请求项的执行结果。 */
export interface BatchSucceededResultItem<TData = unknown> {
  /** 与输入项一致的唯一标识。 */
  id: string;
  /** 当前项已确认成功。 */
  state: "succeeded";
  /** 成功请求的完整通信响应。 */
  response: RestResponse<TData>;
}

/** 失败批量请求项的执行结果。 */
export interface BatchFailedResultItem {
  /** 与输入项一致的唯一标识。 */
  id: string;
  /** 当前项未成功；BATCH_VALIDATION_ABORTED 表示被整批验证阻止执行。 */
  state: "failed";
  /** 失败请求转换后的异常。 */
  error: ClientError;
}

/** 单个批量请求项的可辨识执行结果。 */
export type BatchResultItem<TData = unknown> = BatchSucceededResultItem<TData> | BatchFailedResultItem;

/** WordPress 批量接口支持的验证模式。 */
export type BatchValidationMode = "normal" | "require-all-validate";

/** WordPress 批量接口调用选项。 */
export interface BatchOptions {
  /** 与服务端配置一致的单批数量上限，默认为 25。 */
  maxItems?: number;
  /** 子请求的统一验证模式。 */
  validation?: BatchValidationMode;
  /** 整个批量请求的超时时间，单位为毫秒。 */
  timeoutMs?: number;
  /** 批量请求禁止自动重放，只允许显式指定零次。 */
  retryAttempts?: 0;
  /** 整个批量响应允许读取的最大字节数。 */
  maxResponseBytes?: number;
  /** 用于取消整个批量请求的外部信号。 */
  signal?: AbortSignal;
  /** 包含重试等待的批次总时限，单位毫秒。 */ totalTimeoutMs?: number;
}

/** 发送给 WordPress batch/v1 接口的单个子请求。 */
export interface WordPressBatchSubrequest {
  /** 子请求使用的 HTTP 方法。 */
  method: BatchHttpMethod;
  /** 相对于 wp-json 根目录的路径，包含已序列化的查询参数。 */
  path: string;
  /** 子请求携带的可选请求头。 */
  headers?: Readonly<Record<string, string>>;
  /** 子请求携带的 JSON 对象。 */
  body?: Readonly<Record<string, unknown>>;
}

/** 发送给 WordPress batch/v1 接口的请求体。 */
export interface WordPressBatchRequestBody {
  /** 本次批量请求包含的所有子请求。 */
  requests: readonly WordPressBatchSubrequest[];
  /** 子请求的统一验证模式。 */
  validation?: BatchValidationMode;
}

/** WordPress batch/v1 返回的单个子响应。 */
export interface WordPressBatchSubresponse {
  /** 子响应的 HTTP 状态码。 */
  status: number;
  /** 子响应返回的请求头。 */
  headers?: Readonly<Record<string, string | number | readonly string[]>>;
  /** 子响应返回的已解析数据。 */
  body?: unknown;
}

/** WordPress batch/v1 返回的完整响应体。 */
export interface WordPressBatchResponseBody {
  /** 与请求顺序一致的所有子响应。 */
  responses: readonly (WordPressBatchSubresponse | null)[];
  /** 原生接口在统一验证失败时返回的标记。 */
  failed?: "validation";
}

/** 完整批量请求的聚合结果。 */
export interface BatchResult<TData = unknown> {
  /** 按输入顺序排列的逐项结果。 */
  items: readonly BatchResultItem<TData>[];
  /** 成功项数量。 */
  succeeded: number;
  /** 未成功的项数，包含被统一验证阻止执行的项。 */
  failed: number;
}
