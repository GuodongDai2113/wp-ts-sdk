import { redactUrl } from "./url.js";
import { ClientError } from "../errors/client-error.js";
import { NetworkError } from "../errors/network-error.js";
import { TimeoutError } from "../errors/timeout-error.js";
import type { NormalizedRequest } from "../contracts/request.js";
import { createTimeoutSignal } from "./timeout.js";

/** 负责执行规范化请求的底层 HTTP 传输器。 */
export class HttpTransport {
  /** 实际执行网络请求的 Fetch 实现。 */
  private readonly fetchImplementation: typeof fetch;

  /** 默认使用全局 fetch，离线测试可注入模拟实现。 */
  constructor(fetchImplementation: typeof fetch = fetch) {
    this.fetchImplementation = fetchImplementation;
  }

  /** 执行一次请求并在同一超时范围内消费响应；未传消费函数时仅返回响应头阶段的 Response。 */
  async send<T = Response>(
    request: NormalizedRequest,
    consume: (response: Response, signal: AbortSignal) => Promise<T> = async (response) => response as T,
  ): Promise<T> {
    const timeout = createTimeoutSignal(request.timeoutMs, request.signal);
    try {
      timeout.signal.throwIfAborted();
      const init: RequestInit & { /** Node.js 的 Fetch 要求流式上传显式指定半双工模式。 */ duplex?: "half" } = {
        method: request.method,
        headers: request.headers,
        body: request.body,
        redirect: "manual",
        credentials: request.credentials,
        signal: timeout.signal,
        ...(request.body instanceof ReadableStream ? { duplex: "half" as const } : {}),
      };
      const response = await this.fetchImplementation(request.url, init);
      return await consume(response, timeout.signal);
    } catch (error) {
      if (timeout.didTimeout()) {
        throw new TimeoutError(request.timeoutMs, { cause: error });
      }
      if (request.signal?.aborted) throw request.signal.reason ?? error;
      if (error instanceof ClientError) throw error;
      throw new NetworkError("Unable to complete the HTTP request.", {
        cause: error,
        details: { method: request.method, url: redactUrl(request.url) },
      });
    } finally {
      timeout.dispose();
    }
  }
}
