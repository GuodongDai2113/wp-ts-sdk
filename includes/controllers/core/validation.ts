import type { ReadContext } from "./query.js";
import { isPlainObject, compactObject } from "../../shared/objects.js";

/** 验证只允许单段键名的站点资源标识。 */
export function slug(value: string): string {
  if (typeof value !== "string" || !/^[\w-]+$/.test(value)) throw new TypeError("Invalid resource slug.");
  return value;
}

/** 验证编辑上下文，避免拼写错误导致意外回退。 */
export function contextQuery(context?: ReadContext) {
  if (context !== undefined && context !== "edit" && context !== "view") throw new TypeError("Invalid context.");
  return { context };
}

/** 拒绝未知参数并删除未指定的字段，明确保留零值和空数组。 */
export function checkedFields<T extends object>(input: T, allowed: readonly string[]) {
  if (!isPlainObject(input)) throw new TypeError("Expected an object.");
  for (const key of Object.keys(input)) if (!allowed.includes(key)) throw new TypeError("Unsupported field: " + key);
  return compactObject({ ...input }) as Partial<T>;
}
