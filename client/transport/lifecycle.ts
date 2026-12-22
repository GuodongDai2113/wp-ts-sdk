import type { NormalizedRequest } from "../contracts/request.js";
import type { RestResponse } from "../contracts/response.js";
import { HttpError } from "../errors/http-error.js";
import { createTimeoutSignal } from "./timeout.js";

/** 事件只包含计时和状态信息，避免把请求地址、认证或正文传给日志系统。 */
export interface RequestEvent {
  readonly method: NormalizedRequest["method"];
  readonly elapsedMs: number;
  readonly attempt: number;
  readonly status?: number;
  readonly delayMs?: number;
}
export interface RequestHooks {
  onRequest?(event: RequestEvent): void;
  onResponse?(event: RequestEvent): void;
  onError?(event: RequestEvent): void;
  onRetry?(event: RequestEvent): void;
}

/** 监控失败不能使已成功的写入变为失败，也不能触发重复提交。 */
function notify(handler: RequestHooks[keyof RequestHooks], event: RequestEvent) {
  if (!handler) return;
  try {
    void Promise.resolve(handler(Object.freeze(event))).catch(() => undefined);
  } catch {
    return;
  }
}

/** 单次逻辑调用共享取消信号和总时限，包含重试退避及读取响应的时间。 */
export async function runRequest<T>(
  request: NormalizedRequest,
  defaults: { signal?: AbortSignal; totalTimeoutMs?: number; hooks?: RequestHooks },
  execute: (
    input: NormalizedRequest,
    retry: (error: unknown, index: number, delay: number) => void,
  ) => Promise<RestResponse<T>>,
) {
  const { hooks, signal } = defaults;
  const outer = signal && request.signal ? AbortSignal.any([signal, request.signal]) : (signal ?? request.signal);
  const total = request.totalTimeoutMs ?? defaults.totalTimeoutMs;
  const timer = total === undefined ? undefined : createTimeoutSignal(total, outer);
  const input = { ...request, signal: timer?.signal ?? outer };
  const start = performance.now();
  let attempt = 1;
  const event = (): RequestEvent => ({ attempt, method: request.method, elapsedMs: performance.now() - start });
  try {
    notify(hooks?.onRequest, event());
    input.signal?.throwIfAborted();
    const result = await execute(input, (error, index, delayMs) => {
      notify(hooks?.onRetry, { ...event(), delayMs, status: error instanceof HttpError ? error.status : undefined });
      attempt = index + 1;
    });
    input.signal?.throwIfAborted();
    notify(hooks?.onResponse, { ...event(), status: result.status });
    return result;
  } catch (error) {
    notify(hooks?.onError, { ...event(), status: error instanceof HttpError ? error.status : undefined });
    throw input.signal?.aborted ? input.signal.reason : error;
  } finally {
    timer?.dispose();
  }
}
