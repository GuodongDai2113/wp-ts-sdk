import { ClientError, type ClientErrorOptions } from "./client-error.js";

/** 网络连接、DNS 或底层 fetch 失败时抛出的异常。 */
export class NetworkError extends ClientError {
  /** 创建一个可按策略重试的网络异常。 */
  constructor(message: string, options: ClientErrorOptions = {}) {
    super(message, {
      ...options,
      code: options.code ?? "NETWORK_ERROR",
      retryable: options.retryable ?? true,
    });
  }
}
