import { isObject } from "../../shared/objects.js";

/** 控制器使用的字段表，键为 SDK 属性名，值为服务端参数名。 */
export type FieldMap = Readonly<Record<string, string>>;

/** 所有集合共享的 REST 参数，只转换已声明的名称。 */
export const collectionKeys = {
  /** 指定响应字段。 */
  fields: "_fields",
  /** 每页记录数。 */
  perPage: "per_page",
  /** 排序字段。 */
  orderBy: "orderby",
} as const;

/** 创建端点专用的双向字段转换器，构造时检查映射歧义。 */
export function fieldCodec(fields: FieldMap = {}) {
  const forward = new Map(Object.entries(fields));
  const reverse = new Map<string, string>();
  for (const [key, value] of forward) {
    if (!key || typeof value !== "string" || !value || reverse.has(value) || (key !== value && forward.has(value)))
      throw new TypeError("Ambiguous REST field: " + value);
    reverse.set(value, key);
  }
  /** 仅转换当前对象，拒绝原始键和别名静默覆盖彼此。 */
  function convert(input: object, keys: ReadonlyMap<string, string>) {
    const result: Record<string, unknown> = Object.create(null);
    for (const [key, value] of Object.entries(input)) {
      const name = keys.get(key) ?? key;
      if (Object.hasOwn(result, name)) throw new TypeError("Conflicting REST field: " + name);
      result[name] = value;
    }
    return { ...result };
  }
  return {
    /** 获取单个字段的协议名称，用于构造及校验表单。 */
    name(key: string) {
      return forward.get(key) ?? key;
    },
    /** 编码固定请求参数，动态分类和元数据由调用方原样传入。 */
    encode(input: object) {
      return convert(input, forward);
    },
    /** 解码响应的顶层属性，嵌套结构由资源声明。 */
    decode<T>(input: T): T {
      if (!isObject(input)) throw new TypeError("Expected a REST object.");
      return convert(input, reverse) as T;
    },
  };
}
