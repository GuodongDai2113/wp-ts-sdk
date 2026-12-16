import { postBodyFields, postQueryFields } from "../post/fields.js";
import { termBodyFields, termQueryFields } from "../term/fields.js";
import type { PostConfig, ResourceConfig } from "../contracts/resource.js";
import { assertUniquePositiveIds } from "../../shared/validation.js";
import { isPlainObject } from "../../shared/objects.js";

/** 禁止分类关联覆盖原生字段、查询条件或内部对象属性。 */
const reserved = new Set<string>([
  ...Object.values(postBodyFields),
  ...Object.values(termBodyFields),
  ...Object.values(postQueryFields),
  ...Object.values(termQueryFields),
  // 只读响应字段、特殊协议字段及原型属性不参与普通请求序列化。
  "id",
  "type",
  "tax_relation",
  "link",
  "modified",
  "modified_gmt",
  "guid",
  "generated_slug",
  "permalink_template",
  "class_list",
  "search_columns",
  "search_semantics",
  "_method",
  "_wpnonce",
  "_jsonp",
  "_envelope",
  "_embed",
  "rest_route",
  "constructor",
  "prototype",
  "__proto__",
]);

/** 解析路由时校验分类关联与 REST 字段冲突。 */
export function validateResourceFields(config: ResourceConfig): void {
  if (config.type === "taxonomy") return;
  const fields = new Set<string>();
  for (const [name, field] of Object.entries(config.taxonomies)) {
    if (
      !/^[A-Za-z0-9_-]+$/.test(name) ||
      Object.hasOwn(Object.prototype, name) ||
      typeof field !== "string" ||
      !/^[A-Za-z0-9_-]+$/.test(field) ||
      reserved.has(field)
    )
      throw new TypeError("Invalid or reserved taxonomy field: " + field);
    if (fields.has(field) || fields.has(field + "_exclude") || reserved.has(field + "_exclude"))
      throw new Error("Duplicate taxonomy REST field: " + field);
    fields.add(field);
    fields.add(field + "_exclude");
  }
}

/** 由注册表解析内置别名和自定义分类关联。 */
interface TaxonomyInput {
  /** 分类目录编号。 */
  categories?: number[];
  /** 标签编号。 */
  tags?: number[];
  /** 按分类法标识指定编号列表。 */
  taxonomies?: Record<string, number[]>;
}

/** 按端点的映射验证分类关系，拒绝重复指定同一字段。 */
function mapTerms<T>(config: PostConfig, input: TaxonomyInput, serialize: (ids: number[]) => T) {
  const result: Record<string, T> = {};
  if (input.taxonomies !== undefined && (!isPlainObject(input.taxonomies) || !Object.keys(input.taxonomies).length))
    throw new TypeError("Expected a non-empty taxonomy map.");
  const values = Object.entries(input.taxonomies ?? {});
  if (input.categories !== undefined) values.push(["category", input.categories]);
  if (input.tags !== undefined) values.push(["post_tag", input.tags]);
  for (const [name, ids] of values) {
    const field = Object.hasOwn(config.taxonomies, name) ? config.taxonomies[name] : undefined;
    if (!field) throw new TypeError("Unsupported taxonomy: " + name);
    if (Object.hasOwn(result, field)) throw new TypeError("Duplicate taxonomy input: " + name);
    if (!Array.isArray(ids)) throw new TypeError("Invalid taxonomy IDs: " + name);
    assertUniquePositiveIds(ids, name);
    result[field] = serialize(ids);
  }
  return result;
}

/** 序列化分类条件为集合查询所需的编号列表。 */
export function buildTaxonomyQuery(config: PostConfig, input: TaxonomyInput) {
  return mapTerms(config, input, (ids) => {
    if (!ids.length) throw new TypeError("Invalid taxonomy IDs.");
    return ids.join(",");
  });
}
/** 保留写入关联的编号数组及显式清空语义。 */
export function buildTaxonomyBody(config: PostConfig, input: TaxonomyInput) {
  return mapTerms(config, input, (ids) => ids);
}
