import { assertUniquePositiveIds } from "./validation.js";
import { checkQueryKeys } from "./query.js";

/** 通用文章端点支持的单个分类条件。 */
export interface TaxQueryClause {
  /** 文章类型已关联的分类法标识。 */
  taxonomy: string;
  /** 仅支持按分类项编号匹配。 */
  field?: "id";
  /** 单个分类项编号或一组编号，兼容十进制数字字符串。 */
  terms: string | number | readonly (string | number)[];
  /** 匹配任一项、排除指定项或匹配全部项。 */
  operator?: "IN" | "NOT IN" | "AND";
  /** 是否包含层级分类法下的子项。 */
  includeChildren?: boolean;
}

/** 分类筛选只接受一层条件，按指定关系组合。 */
export interface TaxQueryGroup {
  /** 分类条件之间的逻辑关系。 */
  relation?: "AND" | "OR" | "and" | "or";
  /** 按输入顺序排列的分类条件。 */
  clauses: readonly TaxQueryClause[];
}

/** 条件数组默认使用交集，显式分组可指定并集。 */
export type TaxQueryArgs = TaxQueryGroup["clauses"] | TaxQueryGroup;

/** 补齐默认值并将分类项编号统一为正整数数组。 */
type Clause = Readonly<Required<Omit<TaxQueryClause, "terms">>> & {
  /** 已去除数字字符串表示的分类项编号。 */
  readonly terms: readonly number[];
};

/** 规范化单层分类查询，避免无法表达的条件被静默忽略。 */
export class TaxQuery {
  /** 条件之间的逻辑关系。 */
  readonly relation: "AND" | "OR";
  /** 已校验的单层分类条件。 */
  readonly clauses: readonly Clause[];
  /** 提供经过校验的分类条件列表。 */
  get queries() {
    return this.clauses;
  }

  /** 校验逻辑关系、匹配方式和编号，分类法是否可用由站点注册表判断。 */
  constructor(input: TaxQueryArgs = []) {
    const clauses: Clause[] = [];
    const group =
      input instanceof TaxQuery
        ? { relation: input.relation, clauses: input.clauses }
        : "clauses" in input
          ? input
          : { clauses: input };
    checkQueryKeys(group, ["relation", "clauses"]);
    const relation = group.relation === undefined ? "AND" : group.relation.toUpperCase();
    if ((relation !== "AND" && relation !== "OR") || !Array.isArray(group.clauses))
      throw new TypeError("Invalid query.taxQuery group.");
    this.relation = relation;
    for (const item of group.clauses) {
      checkQueryKeys(item, ["taxonomy", "field", "operator", "includeChildren", "terms"]);
      const { taxonomy, field = "id", operator = "IN", includeChildren = true } = item;
      if (
        typeof taxonomy !== "string" ||
        !taxonomy ||
        field !== "id" ||
        !["IN", "NOT IN", "AND"].includes(operator) ||
        typeof includeChildren !== "boolean"
      )
        throw new TypeError("Unsupported query.taxQuery clause.");
      const values = Array.isArray(item.terms) ? item.terms : [item.terms];
      const terms = values.map((term: unknown) =>
        typeof term === "string" && /^\d+$/.test(term) ? Number(term) : typeof term === "number" ? term : NaN,
      );
      if (!terms.length) throw new TypeError("Invalid taxonomy IDs: " + taxonomy);
      assertUniquePositiveIds(terms, taxonomy);
      Object.freeze(terms);
      clauses.push(Object.freeze({ taxonomy, field, operator, includeChildren, terms }));
    }
    this.clauses = Object.freeze(clauses);
    Object.freeze(this);
  }
}
