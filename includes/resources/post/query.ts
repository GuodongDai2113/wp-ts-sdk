import type { PostListInput } from "../../controllers/index.js";
import { postTarget } from "../../controllers/internal.js";

import type { PostQuery } from "../../models/post-query.js";

/** 将查询模型的文章类型转为路由目标，筛选条件交由文章控制器编码。 */
export function postQueryInput(query: PostQuery): PostListInput {
  const { type, ...filters } = query.params;
  return {
    ...filters,
    /** 沿用已校验的分类条件，避免控制器重复解析。 */
    taxQuery: query.taxQuery,
    target: postTarget(type),
  };
}
