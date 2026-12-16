import type { TermListInput } from "../contracts/query.js";
import type { TermConfig } from "../contracts/resource.js";
import { assertPositiveId } from "../../shared/validation.js";

/** 分类项可按文章编号筛选，仅层级分类法允许指定父项。 */
export function validateTermQuery(input: TermListInput, config: TermConfig) {
  if (input.post !== undefined) assertPositiveId(input.post, "Post");
  if (!config.capabilities.hierarchical && input.parent !== undefined)
    throw new TypeError("Non-hierarchical terms do not support parent.");
  if (input.hideEmpty !== undefined && typeof input.hideEmpty !== "boolean")
    throw new TypeError("hideEmpty must be a boolean.");
}
