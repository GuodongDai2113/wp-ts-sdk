import { ClientError, type ClientErrorOptions } from "./client-error.js";

/** 请求超过限定时间时抛出的异常。 */
export class TimeoutError extends ClientError {
  /** 实际采用的超时时间，单位为毫秒。 */
  readonly timeoutMs: number;

  /** 创建一个记录超时阈值的可重试异常。 */
  constructor(timeoutMs: number, options: ClientErrorOptions = {}) {
    super(`Request timed out after ${timeoutMs} ms.`, {
      ...options,
      code: options.code ?? "REQUEST_TIMEOUT",
      retryable: options.retryable ?? true,
    });
    this.timeoutMs = timeoutMs;
  }
}
