import { Term } from "../../models/term.js";
import { assertPositiveId } from "../../shared/validation.js";
import { isObject, text, integer } from "../../shared/objects.js";

/** 将 REST 分类项转换为分类项模型，额外字段保留在原始响应中。 */
export function termFromRest(row: Record<string, unknown>, taxonomy = "category"): Term {
  assertPositiveId(row.id, "term.id");
  return new Term(
    {
      /** 分类项编号。 */
      id: row.id,
      /** 所属分类法。 */
      taxonomy: text(row.taxonomy) ?? taxonomy,
      /** 分类项名称。 */
      name: text(row.name),
      /** 固定链接别名。 */
      slug: text(row.slug),
      /** 分类项描述。 */
      description: text(row.description),
      /** 上级分类项。 */
      parent: integer(row.parent),
      /** 已关联的对象数量。 */
      count: integer(row.count),
      /** 保留服务端可见的元数据。 */
      meta: isObject(row.meta) ? row.meta : undefined,
    },
    row,
  );
}
