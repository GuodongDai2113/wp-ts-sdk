/** JSON 对象只接受非空且非数组的对象值。 */
export type JsonObject = Record<string, unknown>;

/** 排除原始值、空值和数组，供响应、请求以及本地文件共用。 */
export function isJsonObject(value: unknown): value is JsonObject {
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
  Object.defineProperty(entity, "rest_fields", { value: remote });
}
