/** JSON 对象只接受非空且非数组的对象值。 */
export type JsonObject = Record<string, unknown>;

/** 排除原始值、空值和数组，供响应、请求以及本地文件共用。 */
export function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 移除对象中值为 undefined 的字段，并保留空字符串、零、空数组等显式清空值。 */
export function compactObject<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as Partial<T>;
}

/** 清理远程实体的缺失属性，只复制模型中的已声明字段，额外响应数据通过非枚举属性访问。 */
export function hydrateRemote(entity: object, mapped: object, remote: Record<string, unknown>): void {
  for (const key of Object.keys(entity)) {
    const value = Object.hasOwn(mapped, key) ? Reflect.get(mapped, key) : undefined;
    if (value === undefined) Reflect.deleteProperty(entity, key);
    else Reflect.set(entity, key, value);
  }
  Object.defineProperty(entity, "restFields", { value: remote });
}

/** 读取可选字符串，保留空字符串和原始 HTML。 */
export function text(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** 仅接收安全整数，避免错误响应污染模型的数值字段。 */
export function integer(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) ? value : undefined;
}

/** 请求参数必须是普通记录，拒绝日期、集合和自定义实例。 */
export function isPlainObject(value: unknown): value is JsonObject {
  if (!isObject(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === null || prototype === Object.prototype;
}

/** 递归检查 JSON 值，拒绝非有限数字、循环引用以及会被序列化忽略的值。 */
export function isJsonValue(value: unknown, ancestors = new Set<object>()): boolean {
  if (value === null || typeof value === "string" || typeof value === "boolean" || Number.isFinite(value)) return true;
  if ((!Array.isArray(value) && !isPlainObject(value)) || ancestors.has(value)) return false;
  ancestors.add(value);
  for (const item of Array.isArray(value) ? value : Object.values(value)) {
    if (!isJsonValue(item, ancestors)) return false;
  }
  ancestors.delete(value);
  return true;
}
