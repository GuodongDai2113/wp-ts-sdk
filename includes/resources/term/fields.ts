import type { TermBody } from "../../controllers/index.js";

import { resourceIdentifier } from "../../shared/query.js";
import { isPlainObject } from "../../shared/objects.js";

/** 分类项写入允许在对象中指定分类法。 */
export interface TermWriteFields extends TermBody {
  /** 目标分类法标识。 */
  taxonomy?: string;
}

/** 拆分原生分类法与分类项字段。 */
export function normalizeTermWrite(input: TermWriteFields) {
  if (!isPlainObject(input)) throw new TypeError("Expected term data.");
  const { taxonomy, ...data } = input;
  return { type: resourceIdentifier(taxonomy, "category"), data };
}
