import { MAX_BACKOFF_MS } from "../config/index.js";
import { HttpError } from "../errors/http-error.js";
import { ClientError } from "../errors/client-error.js";

/** 重试执行器的配置。 */
export interface RetryOptions {
  /** 失败后的最大重试次数，不包含首次执行。 */
  attempts: number;
  /** 指数退避的基础延迟，单位为毫秒。 */
  delayMs: number;
  /** 可选取消信号。 */
  signal?: AbortSignal;
  /** 提供此回调时，以其结果替代默认的 ClientError.retryable 判断。首次重试的序号为 1。 */
  shouldRetry?: (error: unknown, retryNumber: number) => boolean;
  /** 在等待前通知调用方，delayMs 已计入服务端要求的最短等待时间。 */
  onRetry?: (error: unknown, retryNumber: number, delayMs: number) => void;
}

/** 等待指定时长，并允许通过取消信号提前中断。 */
function delay(durationMs: number, signal?: AbortSignal): Promise<void> {
  if (durationMs <= 0) return Promise.resolve();
  if (signal?.aborted) return Promise.reject(signal.reason);

  return new Promise((resolve, reject) => {
    /** 等待结束后解除监听，避免同一信号在多次重试间累积回调。 */
    const cleanup = (): void => signal?.removeEventListener("abort", handleAbort);
    /** 取消时立即停止计时，并将调用方的取消原因传回上层。 */
    const handleAbort = (): void => {
      clearTimeout(timer);
      cleanup();
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, durationMs);
    signal?.addEventListener("abort", handleAbort, { once: true });
  });
}

/** 仅对 429 和 503 解析 Retry-After。秒数和 HTTP 日期均换算为剩余毫秒数。 */
function retryAfterMs(error: unknown): number {
  if (!(error instanceof HttpError) || ![429, 503].includes(error.status) || !error.retryAfter) return 0;
  const value = error.retryAfter.trim();
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : 0;
}

/** 按指数退避重试。默认仅重试标为可重试的客户端异常，次数耗尽时抛出最后一次异常。 */
export async function executeWithRetry<T>(operation: () => Promise<T>, options: RetryOptions): Promise<T> {
  if (!Number.isSafeInteger(options.attempts) || options.attempts < 0) {
    throw new TypeError("Retry attempts must be a non-negative integer.");
  }
  if (!Number.isSafeInteger(options.delayMs) || options.delayMs < 0) {
    throw new TypeError("Retry delay must be a non-negative integer.");
  }

  for (let retryNumber = 0; ; retryNumber += 1) {
    options.signal?.throwIfAborted();
    try {
      return await operation();
    } catch (error) {
      const nextRetry = retryNumber + 1;
      const retryable = options.shouldRetry
        ? options.shouldRetry(error, nextRetry)
        : error instanceof ClientError && error.retryable;
      if (!retryable || nextRetry > options.attempts) throw error;

      const minimum = retryAfterMs(error);
      // 截短 Retry-After 会提前重发请求，因此等待时间超出上限时直接返回原错误。
      if (minimum > MAX_BACKOFF_MS) throw error;
      const backoff = Math.min(MAX_BACKOFF_MS, options.delayMs * 2 ** Math.min(retryNumber, 31));
      const waitMs = Math.max(minimum, backoff);
      options.onRetry?.(error, nextRetry, waitMs);
      await delay(waitMs, options.signal);
    }
  }
}
