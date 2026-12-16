import { termTarget } from "../../controllers/internal.js";

import { TermQuery, type TermQueryArgs } from "../../models/term-query.js";

/** 保留分类项查询模型并分离目标分类法。 */
export function termQueryInput(args: TermQueryArgs) {
  const query = new TermQuery(args);
  const { taxonomy, ...filters } = query.params;
  return { query, request: { ...filters, target: termTarget(taxonomy) } };
}
