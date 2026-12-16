import { assertOptionalNonNegativeId, assertUniquePositiveIds } from "../../shared/validation.js";
import { postOrderFields, termOrderFields } from "../../shared/order.js";
import type { QueryParameters } from "../../../client/index.js";
import type { ResourceConfig } from "../contracts/resource.js";
import type { ResourceListInput, PostListInput } from "../contracts/query.js";
import { postQueryFields, postTaxonomyKeys, postQueryCodec } from "../post/fields.js";
import { termQueryFields, termQueryCodec } from "../term/fields.js";
import { postQuery } from "../post/query.js";
import { validateTermQuery } from "../term/query.js";

/** 按集合目标缩小输入类型，运行时另行校验字段白名单。 */
function isPost(input: ResourceListInput): input is PostListInput {
  return input.target.type === "post";
}

/** 对共用参数和排序前置条件进行校验。 */
function validateCommon(input: ResourceListInput, allowed: readonly string[]) {
  if (input.fields !== undefined && typeof input.fields !== "string") throw new TypeError("Invalid fields.");
  if (input.context !== undefined && !["view", "edit"].includes(input.context)) throw new TypeError("Invalid context.");
  if (input.search !== undefined && typeof input.search !== "string") throw new TypeError("Invalid search.");
  for (const key of ["include", "exclude", "authorExclude", "parentExclude"] as const) {
    if (input[key]?.length === 0) throw new TypeError(key + " must not be empty.");
    assertUniquePositiveIds(input[key], key);
  }
  if (input.order !== undefined && !["asc", "desc"].includes(input.order)) throw new TypeError("Invalid order.");

  if (input.orderBy !== undefined && !allowed.includes(input.orderBy)) throw new TypeError("Invalid orderBy.");
  if (input.orderBy === "relevance" && !input.search?.trim()) throw new TypeError("Relevance requires search.");
  if (input.orderBy === "include" && !input.include) throw new TypeError("Ordering by include requires include.");
  if (input.orderBy === "includeSlugs" && !input.slug) throw new TypeError("Ordering by includeSlugs requires slug.");
  assertOptionalNonNegativeId(input.parent, "Parent");
  const slugs = Array.isArray(input.slug) ? input.slug : [input.slug];
  if (input.slug !== undefined && (!slugs.length || slugs.some((slug) => typeof slug !== "string" || !slug.trim())))
    throw new TypeError("Invalid slug.");
}

/** 按接口声明选择可序列化字段，数组使用集合控制器接受的逗号列表。 */
export function buildResourceQuery(input: ResourceListInput, config: ResourceConfig): QueryParameters {
  const post = isPost(input);
  const fields = post ? postQueryFields : termQueryFields;
  const fixed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (key === "target" || (post && postTaxonomyKeys.some((name) => name === key))) continue;
    if (!Object.hasOwn(fields, key)) throw new TypeError("Unsupported REST query field: " + key);
    if (value !== undefined) fixed[key] = Array.isArray(value) ? value.join(",") : value;
  }
  validateCommon(input, post ? postOrderFields : termOrderFields);
  if (input.orderBy === "menuOrder") fixed.orderBy = "menu_order";
  if (input.orderBy === "includeSlugs") fixed.orderBy = "include_slugs";
  if (input.orderBy === "termGroup") fixed.orderBy = "term_group";
  if (isPost(input) && config.type === "post") {
    return { ...postQueryCodec.encode(fixed), ...postQuery(input, config) } as QueryParameters;
  }
  if (!isPost(input) && config.type === "taxonomy") {
    validateTermQuery(input, config);
    return termQueryCodec.encode(fixed) as QueryParameters;
  }
  throw new TypeError("Mismatched resource target.");
}
