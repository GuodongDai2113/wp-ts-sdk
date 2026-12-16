import type { PostBody } from "../../controllers/index.js";

import { resourceIdentifier } from "../../shared/query.js";
import { isPlainObject } from "../../shared/objects.js";

/** 文章写入字段和端点选择参数。 */
export interface PostWriteFields extends PostBody {
  /** 目标文章类型，默认使用普通文章。 */
  type?: string;
}
/** 拆分原生文章类型与文章字段。 */
export function normalizePostWrite(input: PostWriteFields) {
  if (!isPlainObject(input)) throw new TypeError("Expected post data.");
  const { type, ...data } = input;
  return { type: resourceIdentifier(type, "post"), data };
}
