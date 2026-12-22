import { runRequest, type RequestHooks } from "../transport/lifecycle.js";
import type { CommunicationOptions, NormalizedRequest, HttpMethod, RestRequest } from "../contracts/request.js";
import { HttpTransport } from "../transport/http.js";
import { executeWithRetry } from "../transport/retry.js";
import type { RestResponse } from "../contracts/response.js";
import { parseResponse } from "./response.js";
import type { AuthenticationConfig } from "../transport/authentication.js";
import { applyAuthentication } from "../transport/authentication.js";
import { hasHeader, mergeHeaders } from "../transport/headers.js";
import { buildRequestUrl, assertQuery, type RestRouteOptions } from "./url.js";
import { serializeRequestBody } from "../transport/body.js";

/** 请求分发器的依赖配置。 */
export interface DispatcherOptions {
  hooks?: RequestHooks;
  signal?: AbortSignal;
  totalTimeoutMs?: number;
  /** 执行单次网络请求的 HTTP 传输器。 */
  transport?: HttpTransport;
  /** 提供重试延迟等默认值的运行时配置。 */
  communication: CommunicationOptions;
}

/** 统一负责 HTTP 发送、响应解析、异常归一化与重试调度。 */
export class RequestDispatcher {
  /** 执行单次网络请求的 HTTP 传输器。 */
  private readonly transport: HttpTransport;
  /** 提供重试延迟等默认值的运行时配置。 */
  private readonly communication: CommunicationOptions;

  /** 未注入传输器时使用运行环境的 Fetch 实现。 */
  constructor(private readonly options: DispatcherOptions) {
    this.transport = options.transport ?? new HttpTransport();
    this.communication = options.communication;
  }

  /** 流式下载只发送一次，错误响应仍按标准 REST 异常处理。 */
  download(request: NormalizedRequest, consume: (chunk: Uint8Array, signal?: AbortSignal) => Promise<void> | void) {
    return runRequest(request, this.options, (request) =>
      this.transport.send(request, (response, signal) =>
        parseResponse<void>(response, request.maxResponseBytes, signal, "bytes", request.url, consume),
      ),
    );
  }
  /** 每次尝试都包含响应解析，使可重试的 HTTP 错误也能进入退避流程。 */
  async dispatch<TData = unknown>(request: NormalizedRequest): Promise<RestResponse<TData>> {
    return runRequest(request, this.options, (request, onRetry) =>
      executeWithRetry(
        async () =>
          this.transport.send(request, (response, signal) =>
            parseResponse<TData>(response, request.maxResponseBytes, signal, request.responseType, request.url),
          ),
        {
          attempts: request.retryAttempts,
          delayMs: this.communication.retryDelayMs,
          signal: request.signal,
          onRetry,
        },
      ),
    );
  }
}

/** 请求规范化器需要的客户端级配置。 */
export interface RequestBuilderOptions {
  /** WordPress 站点根地址。 */
  baseUrl: string;
  /** 已校验的站点 REST 路由配置。 */
  route: RestRouteOptions;
  /** 可选认证配置。 */
  authentication?: AuthenticationConfig;
  /** 请求级同名头可覆盖默认值，匿名请求还会移除 Cookie 和 WordPress Nonce。 */
  defaultHeaders: Readonly<Record<string, string>>;
  /** 客户端默认通信策略。 */
  communication: CommunicationOptions;
  /** 默认响应体最大字节数。 */
  maxResponseBytes: number;
}

/** 仅允许读取方法使用客户端的默认重试次数。 */
function isReadMethod(method: HttpMethod): boolean {
  return method === "GET" || method === "HEAD";
}

/** 校验请求级数值选项是否为指定范围内的安全整数。 */
function assertInteger(name: string, value: number, minimum: number): void {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new TypeError(`${name} must be an integer greater than or equal to ${minimum}.`);
  }
}

/** 将业务请求补全为可由 HTTP 传输层直接执行的规范化请求。 */
export function normalizeRequest<TBody>(
  request: RestRequest<TBody>,
  options: RequestBuilderOptions,
): NormalizedRequest {
  if (request.responseType !== undefined && !["auto", "json", "text", "bytes"].includes(request.responseType)) {
    throw new TypeError("Invalid response type.");
  }
  const method = request.method.toUpperCase() as HttpMethod;
  if (!["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    throw new TypeError("Unsupported HTTP method.");
  }
  if ((method === "GET" || method === "HEAD") && request.body !== undefined) {
    throw new TypeError(`${method} requests must not contain a body.`);
  }

  const timeoutMs = request.timeoutMs ?? options.communication.requestTimeoutMs;
  const retryAttempts = request.retryAttempts ?? (isReadMethod(method) ? options.communication.retryAttempts : 0);
  const maxResponseBytes = request.maxResponseBytes ?? options.maxResponseBytes;
  assertInteger("Request timeout", timeoutMs, 1);
  assertInteger("Retry attempts", retryAttempts, 0);
  assertInteger("Response byte limit", maxResponseBytes, 1);

  const anonymous = request.authenticated === false;
  assertQuery(request.query, anonymous);
  const initialHeaders = { ...mergeHeaders(options.defaultHeaders, request.headers) };
  for (const name of Object.keys(initialHeaders)) {
    const canonical = name.replaceAll("_", "-");
    if (canonical === "x-http-method-override") throw new TypeError("HTTP method override is not supported.");
    if (anonymous && (canonical === "cookie" || canonical === "x-wp-nonce")) delete initialHeaders[name];
  }
  if (hasHeader(initialHeaders, "authorization")) {
    throw new TypeError("Authorization header must be configured on the WordPress REST client.");
  }
  const serialized = serializeRequestBody(request.body, initialHeaders, request.bodyFormat);
  if (serialized.body instanceof ReadableStream && retryAttempts > 0) {
    throw new TypeError("Streaming request bodies cannot be retried.");
  }
  const headers = applyAuthentication(
    serialized.headers,
    request.authenticated === false ? undefined : options.authentication,
  );

  return {
    method,
    url: buildRequestUrl(options.baseUrl, request.path, request.query, options.route),
    credentials: anonymous ? "omit" : undefined,
    headers,
    ...(serialized.body === undefined ? {} : { body: serialized.body }),
    totalTimeoutMs: request.totalTimeoutMs,
    timeoutMs,
    retryAttempts,
    maxResponseBytes,
    responseType: request.responseType ?? "auto",
    ...(request.signal ? { signal: request.signal } : {}),
  };
}
