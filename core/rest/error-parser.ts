import type { WordPressErrorPayload } from "../contracts/response.js";
/** 判断解析后的响应是否为标准 WordPress 错误对象。 */
export function isWordPressErrorPayload(value: unknown): value is WordPressErrorPayload {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<WordPressErrorPayload>;
  return typeof candidate.code === "string" && typeof candidate.message === "string";
}
