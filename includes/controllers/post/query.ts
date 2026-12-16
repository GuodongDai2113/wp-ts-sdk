import { TaxQuery } from "../../shared/taxonomy-query.js";
import type { PostListInput } from "../contracts/query.js";
import type { PostConfig } from "../contracts/resource.js";
import { buildTaxonomyQuery } from "../content/taxonomy.js";
import { assertDateTime, assertPositiveId, assertUniquePositiveIds } from "../../shared/validation.js";
import type { QueryParameters } from "../../../client/index.js";

/** 按核心文章控制器的单层分类条件协议，生成包含、排除与层级查询参数。 */
function taxonomyFilters(group: TaxQuery, config: PostConfig, args: PostListInput) {
  const result: Record<string, QueryParameters[string]> = Object.create(null);
  if (!group.queries.length && args.categoriesExclude === undefined && args.tagsExclude === undefined) return result;
  const seen = new Set<string>();
  for (const key of Object.keys(args.taxonomies ?? {})) seen.add("+" + key);
  if (args.categories !== undefined) seen.add("+category");
  if (args.tags !== undefined) seen.add("+post_tag");
  if (group.relation === "OR") {
    if (seen.size || args.categoriesExclude !== undefined || args.tagsExclude !== undefined)
      throw new TypeError("Use only taxQuery clauses for OR.");
    result.tax_relation = "OR";
  }

  /** 复用资源的分类法映射及编号校验，禁止重复条件静默覆盖。 */
  function add(name: string, terms: readonly number[], op: "IN" | "AND" | "NOT IN", children: boolean) {
    const excluded = op === "NOT IN";
    const key = (excluded ? "-" : "+") + name;
    if (seen.has(key)) throw new TypeError("Duplicate taxonomy filter: " + name);
    seen.add(key);
    const [[base, values]] = Object.entries(buildTaxonomyQuery(config, { taxonomies: { [name]: [...terms] } }));
    const field = excluded ? base + "_exclude" : base;
    if (children || op === "AND") {
      result[field + "[terms]"] = values;
      if (children) result[field + "[include_children]"] = true;
      if (op === "AND") result[field + "[operator]"] = "AND";
    } else result[field] = values;
  }

  if (args.categoriesExclude !== undefined) add("category", args.categoriesExclude, "NOT IN", false);
  if (args.tagsExclude !== undefined) add("post_tag", args.tagsExclude, "NOT IN", false);
  for (const clause of group.queries) {
    add(
      clause.taxonomy,
      clause.terms,
      clause.operator,
      config.hierarchicalTaxonomies.includes(clause.taxonomy) && clause.includeChildren,
    );
  }
  return result;
}

/** 校验文章专用条件，单独生成依赖站点注册信息的分类字段。 */
export function postQuery(input: PostListInput, config: PostConfig) {
  if (input.menuOrder !== undefined && (!config.capabilities.menuOrder || !Number.isSafeInteger(input.menuOrder)))
    throw new TypeError("Invalid menuOrder filter.");
  for (const value of [input.sticky, input.ignoreSticky]) {
    if (value !== undefined && (!config.capabilities.sticky || typeof value !== "boolean"))
      throw new TypeError("Sticky filters require ordinary posts and boolean values.");
  }
  if (!config.capabilities.hierarchical && (input.parent !== undefined || input.parentExclude !== undefined))
    throw new Error("Parent filters require a hierarchical type.");
  const states = Array.isArray(input.status) ? input.status : [input.status];
  if (input.status !== undefined && (!states.length || states.some((v) => typeof v !== "string" || !v.trim())))
    throw new TypeError("Invalid status.");
  assertDateTime(input.modifiedAfter, "modifiedAfter");
  assertDateTime(input.modifiedBefore, "modifiedBefore");
  if (typeof input.author === "number") assertPositiveId(input.author, "Author");
  else if (input.author !== undefined) {
    if (!input.author.length) throw new TypeError("Author must be a non-empty id array.");
    assertUniquePositiveIds(input.author, "Author");
  }
  if (input.categories && !config.taxonomies.category) throw new Error("Unsupported categories filter.");
  if (input.tags && !config.taxonomies.post_tag) throw new Error("Unsupported tags filter.");
  if (input.orderBy === "menuOrder" && !config.capabilities.menuOrder) throw new Error("Unsupported menuOrder.");
  assertDateTime(input.after, "after");
  assertDateTime(input.before, "before");

  const direct = buildTaxonomyQuery(config, input);
  const extra = taxonomyFilters(
    input.taxQuery instanceof TaxQuery ? input.taxQuery : new TaxQuery(input.taxQuery),
    config,
    input,
  );
  return { ...direct, ...extra };
}
