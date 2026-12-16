import { hasHeader, mergeHeaders } from "./headers.js";

/** 请求体序列化后的传输数据。 */
export interface SerializedBody {
  /** 可直接交给 Fetch 的请求体。 */
  body?: BodyInit;
  /** 序列化过程补充的请求头。 */
  headers: Readonly<Record<string, string>>;
}

/** 判断值是否可以作为原生 Fetch 请求体直接发送。 */
function isNativeBody(value: unknown): value is BodyInit {
  return (
    typeof value === "string" ||
    value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value) ||
    value instanceof Blob ||
    value instanceof FormData ||
    value instanceof URLSearchParams ||
    value instanceof ReadableStream
  );
}

/** 将调用方请求数据序列化为 Fetch 可接受的请求体。 */
export function serializeRequestBody(
  value: unknown,
  initialHeaders: Readonly<Record<string, string>> = {},
  format?: "json" | "raw",
): SerializedBody {
  if (value === undefined) return { headers: initialHeaders };
  if (format !== undefined && format !== "json" && format !== "raw") throw new TypeError("Invalid body format.");
  // 表单边界由 Fetch 根据实际内容生成，不能复用客户端的默认 JSON 请求头。
  if (format !== "json" && value instanceof FormData) {
    const headers = new Headers(initialHeaders);
    headers.delete("content-type");
    return { body: value, headers: Object.fromEntries(headers) };
  }
  if (format !== "json" && isNativeBody(value)) return { body: value, headers: initialHeaders };
  if (format === "raw") throw new TypeError("Raw body must be a native BodyInit value.");

  if (format === "json" && hasHeader(initialHeaders, "content-type")) {
    const media = new Headers(initialHeaders).get("content-type")?.split(";")[0].trim();
    if (!media || !/^application\/(?:[\w.-]+\+)?json$/i.test(media))
      throw new TypeError("JSON body requires a JSON Content-Type.");
  }
  const headers = hasHeader(initialHeaders, "content-type")
    ? initialHeaders
    : mergeHeaders(initialHeaders, {
        "Content-Type": "application/json; charset=utf-8",
      });
  try {
    const body = JSON.stringify(value);
    if (body === undefined) throw new TypeError("Request body cannot be serialized.");
    return { body, headers };
  } catch (error) {
    throw new TypeError("Request body must be JSON serializable or a native BodyInit value.", { cause: error });
  }
}
