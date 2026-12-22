import type { RequestHooks } from "./transport/lifecycle.js";
import type { RestRequester, BatchRequester } from "./contracts/client.js";
import {
  DEFAULT_REQUEST_TIMEOUT_MS,
  DEFAULT_RETRY_ATTEMPTS,
  DEFAULT_RETRY_DELAY_MS,
  DEFAULT_MAX_RESPONSE_BYTES,
  MAX_TIMER_MS,
} from "./config/index.js";
import type { CommunicationOptions, RestRequest } from "./contracts/request.js";
import { normalizeBaseUrl, normalizeRoute, type RestRouteOptions } from "./rest/url.js";
import { createAuthenticationHeaders, type AuthenticationConfig } from "./transport/authentication.js";
import { HttpTransport } from "./transport/http.js";
import type {
  BatchOptions,
  BatchRequestItem,
  BatchResult,
  WordPressBatchRequestBody,
  WordPressBatchResponseBody,
} from "./contracts/batch.js";
import type { RestResponse } from "./contracts/response.js";
import { mergeHeaders } from "./transport/headers.js";
import { createBatchRequest, parseBatchResponse } from "./rest/batch.js";
import { RequestDispatcher, normalizeRequest, type RequestBuilderOptions } from "./rest/request.js";

/** 通信客户端的创建选项。 */
export interface WordPressClientOptions {
  /** 可选的客户端名称，用于区分连接实例。 */
  name?: string;
  /** 取消该客户端的全部调用，包括后续请求。 */ signal?: AbortSignal;
  /** 包含退避的总时限，单位毫秒。 */ totalTimeoutMs?: number;
  /** 每次逻辑请求的观察回调。 */ hooks?: RequestHooks;
  /** WordPress 站点根地址。 */
  baseUrl: string;
  /** 客户端统一管理的认证配置。 */
  authentication?: AuthenticationConfig;
  /** 站点固定链接模式及 REST 前缀。 */
  route?: RestRouteOptions;
  /** 默认请求头，匿名请求将过滤身份信息。 */
  defaultHeaders?: Readonly<Record<string, string>>;
  /** 可覆盖的默认通信策略，不读取环境变量。 */
  communication?: Partial<CommunicationOptions>;
  /** 单个响应体允许读取的最大字节数。 */
  maxResponseBytes?: number;
  /** 可替换的 Fetch 实现。 */
  fetchImplementation?: typeof fetch;
}

/** 面向业务服务的统一 WordPress 通信客户端。 */
export class WordPressClient implements RestRequester, BatchRequester {
  /** 创建实例时指定的名称，未指定时为 undefined。 */
  readonly name: string | undefined;
  /** 当前客户端实际请求的规范化站点根地址。 */
  readonly siteUrl: string;

  /** JSON 序列化只公开实例名称与站点地址，避免将认证配置写入日志。 */
  toJSON(): { /** 连接标识。 */ name: string | undefined; /** 站点根地址。 */ siteUrl: string } {
    return { name: this.name, siteUrl: this.siteUrl };
  }

  /** 请求规范化器需要的客户端级配置。 */
  readonly #requestOptions: RequestBuilderOptions;
  /** 负责发送、解析和重试请求的分发器。 */
  readonly #dispatcher: RequestDispatcher;
  /** 在首次请求前校验站点、认证和通信配置，并保存独立的配置副本。 */
  constructor(options: WordPressClientOptions) {
    if (options.name !== undefined && (typeof options.name !== "string" || !options.name.trim())) {
      throw new TypeError("Client name must be a non-blank string.");
    }
    if (
      options.totalTimeoutMs !== undefined &&
      (!Number.isSafeInteger(options.totalTimeoutMs) ||
        options.totalTimeoutMs < 1 ||
        options.totalTimeoutMs > MAX_TIMER_MS)
    )
      throw new TypeError("Invalid total request timeout.");
    this.name = options.name?.trim();
    this.siteUrl = normalizeBaseUrl(options.baseUrl);
    createAuthenticationHeaders(options.authentication);
    const communication = resolveCommunicationOptions(options.communication);
    const maxResponseBytes = options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
    if (!Number.isSafeInteger(maxResponseBytes) || maxResponseBytes <= 0) {
      throw new TypeError("Response byte limit must be a positive safe integer.");
    }
    this.#requestOptions = {
      baseUrl: this.siteUrl,
      route: normalizeRoute(options.route),
      authentication: options.authentication ? Object.freeze({ ...options.authentication }) : undefined,
      defaultHeaders: mergeHeaders({ Accept: "application/json" }, options.defaultHeaders),
      communication,
      maxResponseBytes,
    };
    this.#dispatcher = new RequestDispatcher({
      communication,
      hooks: { ...options.hooks },
      signal: options.signal,
      totalTimeoutMs: options.totalTimeoutMs,
      transport: new HttpTransport(options.fetchImplementation),
    });
  }

  /** 按客户端配置补全相对路径和认证信息。TData 描述预期数据结构，不执行运行时结构校验。 */
  async request<TData = unknown, TBody = unknown>(request: RestRequest<TBody>): Promise<RestResponse<TData>> {
    return this.#dispatcher.dispatch<TData>(normalizeRequest(request, this.#requestOptions));
  }

  /** 逐块下载 REST 资源，等待每次写入完成并禁用重试，避免重复写入已消费的数据。 */
  async download(
    request: Omit<RestRequest, "method" | "body" | "bodyFormat" | "retryAttempts" | "responseType">,
    consume: (chunk: Uint8Array, signal?: AbortSignal) => Promise<void> | void,
  ) {
    if (typeof consume !== "function") throw new TypeError("Missing download consumer.");
    const normalized = normalizeRequest(
      { ...request, method: "GET", body: undefined, retryAttempts: 0 },
      this.#requestOptions,
    );
    return this.#dispatcher.download(normalized, consume);
  }
  /** 空批次直接返回零计数。非空批次通过 batch/v1 提交，调用方需逐项检查结果。 */
  async batch<TData = unknown>(
    items: readonly BatchRequestItem[],
    options: BatchOptions = {},
  ): Promise<BatchResult<TData>> {
    if (items.length === 0) return { items: [], succeeded: 0, failed: 0 };

    const snapshot = items.map((item) => ({
      ...item,
      request: {
        ...item.request,
        query: item.request.query ? structuredClone(item.request.query) : undefined,
      },
    }));
    const request = createBatchRequest(snapshot, options);
    const response = await this.request<WordPressBatchResponseBody, WordPressBatchRequestBody>(request);
    return parseBatchResponse<TData>(snapshot, response);
  }
}

/** 复制并校验客户端通信策略，避免共享调用方的可变配置。 */
function resolveCommunicationOptions(options: Partial<CommunicationOptions> = {}): Readonly<CommunicationOptions> {
  const resolved = {
    requestTimeoutMs: DEFAULT_REQUEST_TIMEOUT_MS,
    retryAttempts: DEFAULT_RETRY_ATTEMPTS,
    retryDelayMs: DEFAULT_RETRY_DELAY_MS,
    ...Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)),
  };
  for (const [name, value] of Object.entries(resolved)) {
    if (
      (name !== "retryAttempts" && value > MAX_TIMER_MS) ||
      !Number.isSafeInteger(value) ||
      value < (name === "requestTimeoutMs" ? 1 : 0)
    ) {
      throw new TypeError(`Invalid communication option: ${name}`);
    }
  }
  return Object.freeze(resolved);
}
