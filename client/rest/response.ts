import type { ResponseType } from "../contracts/response.js";
import { ClientError } from "../errors/client-error.js";
import { NetworkError } from "../errors/network-error.js";
import { HttpError } from "../errors/http-error.js";
import { WordPressError } from "../errors/wordpress-error.js";
import type { RestResponse, ResponsePagination } from "../contracts/response.js";
import { headersToRecord } from "../transport/headers.js";

import { isWordPressErrorPayload } from "./error-parser.js";
import { DEFAULT_MAX_RESPONSE_BYTES } from "../config/index.js";
import { redactUrl } from "../transport/url.js";

/** 只保留限流和重试相关的响应头，避免将认证信息写入异常。 */
function errorContext(response: Response, url: string) {
  const retryAfter = response.headers.get("retry-after");
  return {
    /** 原始 HTTP 状态码。 */
    status: response.status,
    /** 原始 HTTP 状态文本。 */
    statusText: response.statusText,
    /** 不携带查询参数的诊断地址。 */
    details: { url: redactUrl(url) },
    /** 服务端建议的最短等待时间。 */
    retryAfter: retryAfter ?? undefined,
  };
}
/** 将可选的十进制响应头解析为非负整数。 */
function parseCountHeader(value: string | null): number | undefined {
  if (value === null || !/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

/** 从 WordPress 标准响应头中提取分页信息。 */
export function parsePagination(headers: Headers): ResponsePagination | undefined {
  const total = parseCountHeader(headers.get("x-wp-total"));
  const totalPages = parseCountHeader(headers.get("x-wp-totalpages"));
  if (total === undefined && totalPages === undefined) return undefined;
  return {
    ...(total === undefined ? {} : { total }),
    ...(totalPages === undefined ? {} : { totalPages }),
  };
}

/** 读取字节块时遵守大小和取消限制，传入消费函数时逐块等待写入并释放内存。 */
async function readResponseBytes(
  response: Response,
  maxResponseBytes: number,
  signal?: AbortSignal,
  consume?: (chunk: Uint8Array, signal?: AbortSignal) => Promise<void> | void,
): Promise<Uint8Array> {
  if (!Number.isSafeInteger(maxResponseBytes) || maxResponseBytes <= 0) {
    throw new TypeError("Response byte limit must be a positive safe integer.");
  }
  signal?.throwIfAborted();
  if (!response.body) return new Uint8Array();
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxResponseBytes) {
    void response.body?.cancel().catch(() => undefined);
    throw new ClientError(`WordPress response body exceeds ${maxResponseBytes} bytes.`, { code: "RESPONSE_TOO_LARGE" });
  }
  const reader = response.body.getReader();
  /** 超时或外部取消时中断流读取，包含无法自行响应 Fetch 信号的流。 */
  const abortRead = (): void => {
    void reader.cancel(signal?.reason).catch(() => undefined);
  };
  signal?.addEventListener("abort", abortRead, { once: true });
  const chunks: Uint8Array[] = [];
  let received = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      received += value.byteLength;
      if (received > maxResponseBytes) {
        void reader.cancel("response_too_large").catch(() => undefined);
        throw new ClientError(`WordPress response body exceeds ${maxResponseBytes} bytes.`, {
          code: "RESPONSE_TOO_LARGE",
        });
      }
      if (consume) {
        const pending = consume(value, signal);
        if (pending && signal) {
          /** 等待下游写入时继续响应取消，消费函数自身也可用信号中止写入。 */
          let abortWrite: () => void;
          const cancelled = new Promise<never>((_, reject) => {
            abortWrite = () => reject(signal.reason);
            if (signal.aborted) abortWrite();
            else signal.addEventListener("abort", abortWrite, { once: true });
          });
          try {
            await Promise.race([pending, cancelled]);
          } finally {
            signal.removeEventListener("abort", abortWrite!);
          }
        } else await pending;
      } else chunks.push(value);
    }
  } catch (error) {
    void reader.cancel(error).catch(() => undefined);
    if (signal?.aborted) throw signal.reason;
    if (error instanceof ClientError) throw error;
    throw new NetworkError("Unable to read the HTTP response body.", {
      cause: error,
    });
  } finally {
    signal?.removeEventListener("abort", abortRead);
    reader.releaseLock();
  }

  if (consume) return new Uint8Array();
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/** 根据内容类型和实际文本形态解析 HTTP 响应体。 */
async function parseBody(
  response: Response,
  maxResponseBytes: number,
  signal?: AbortSignal,
  responseType: ResponseType = "auto",
): Promise<unknown> {
  signal?.throwIfAborted();
  if (response.status === 204 || response.status === 205) return undefined;
  const bytes = await readResponseBytes(response, maxResponseBytes, signal);
  if (responseType === "bytes") return bytes;
  if (!bytes.byteLength) return undefined;
  const text = new TextDecoder().decode(bytes);
  if (responseType === "text") return text;

  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (
    responseType === "auto" &&
    contentType &&
    !contentType.includes("json") &&
    !contentType.startsWith("text/") &&
    !contentType.includes("xml") &&
    !contentType.includes("javascript")
  )
    return bytes;
  const looksLikeJson = /^\s*[[{]/.test(text);
  if (responseType === "json" || contentType.includes("json") || looksLikeJson) {
    try {
      return JSON.parse(text);
    } catch (error) {
      if (responseType === "json" || contentType.includes("json")) {
        throw new ClientError("The server returned invalid JSON.", {
          code: "INVALID_JSON_RESPONSE",
          cause: error,
        });
      }
    }
  }
  return text;
}

/** 解析原始 HTTP 响应并将非成功响应转换为统一异常。 */
export async function parseResponse<TData = unknown>(
  response: Response,
  maxResponseBytes = DEFAULT_MAX_RESPONSE_BYTES,
  signal?: AbortSignal,
  responseType: ResponseType = "auto",
  requestUrl = "",
  consume?: (chunk: Uint8Array, signal?: AbortSignal) => Promise<void> | void,
): Promise<RestResponse<TData>> {
  // 自定义 Fetch 返回的 Response 可能未设置地址，此时使用实际请求地址。
  const url = response.url || requestUrl;
  if (!["auto", "json", "text", "bytes"].includes(responseType)) throw new TypeError("Invalid response type.");
  if (response.status >= 300 && response.status < 400) {
    void response.body?.cancel().catch(() => undefined);
    throw new HttpError("WordPress REST requests do not follow redirects.", {
      status: response.status,
      statusText: response.statusText,
      code: "UNSAFE_REDIRECT",
      details: {
        url: redactUrl(url),
        location: redactUrl(response.headers.get("location") ?? ""),
      },
    });
  }
  let data: unknown;
  try {
    if (consume && response.ok) await readResponseBytes(response, maxResponseBytes, signal, consume);
    else data = await parseBody(response, maxResponseBytes, signal, response.ok ? responseType : "auto");
  } catch (error) {
    if (response.ok || !(error instanceof ClientError) || error.code !== "INVALID_JSON_RESPONSE") throw error;
    throw new HttpError(`HTTP request failed with status ${response.status}.`, {
      ...errorContext(response, url),
      cause: error,
    });
  }
  if (!response.ok) {
    if (isWordPressErrorPayload(data)) {
      throw new WordPressError(data.message, {
        ...errorContext(response, url),
        responseBody: data,
        wordpressCode: data.code,
        wordpressData: data.data,
      });
    }
    throw new HttpError(`HTTP request failed with status ${response.status}.`, {
      ...errorContext(response, url),
      responseBody: data,
    });
  }

  const pagination = parsePagination(response.headers);
  return {
    status: response.status,
    statusText: response.statusText,
    ok: response.ok,
    url,
    headers: headersToRecord(response.headers),
    data: data as TData,
    ...(pagination ? { pagination } : {}),
  };
}
