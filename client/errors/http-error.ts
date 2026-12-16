import { ClientError, type ClientErrorOptions } from "./client-error.js";

/** 非成功 HTTP 响应的附加选项。 */
export interface HttpErrorOptions extends ClientErrorOptions {
  /** 服务器返回的 HTTP 状态码。 */
  status: number;
  /** 服务器返回的 HTTP 状态文本。 */
  statusText?: string;
  /** 已解析的响应体。 */
  responseBody?: unknown;
  /** 服务端建议的重试时间，保留 Retry-After 原始值。 */
  retryAfter?: string;
}

/** 收到非 2xx HTTP 响应时抛出的异常。 */
export class HttpError extends ClientError {
  /** 服务器返回的 HTTP 状态码。 */
  readonly status: number;
  /** 服务器返回的 HTTP 状态文本。 */
  readonly statusText?: string;
  /** 已解析的响应体。 */
  readonly responseBody?: unknown;
  /** 服务端返回的等待秒数或 HTTP 日期。 */
  readonly retryAfter?: string;

  /** 创建一个保留状态码与响应体的 HTTP 异常。 */
  constructor(message: string, options: HttpErrorOptions) {
    const retryable = options.retryable ?? [408, 429, 500, 502, 503, 504].includes(options.status);
    super(message, {
      ...options,
      code: options.code ?? "HTTP_ERROR",
      retryable,
    });
    this.status = options.status;
    this.statusText = options.statusText;
    this.responseBody = options.responseBody;
    this.retryAfter = options.retryAfter;
  }
}
