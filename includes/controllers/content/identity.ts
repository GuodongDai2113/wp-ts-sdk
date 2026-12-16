import { isObject } from "../../shared/objects.js";
import { assertPositiveId } from "../../shared/validation.js";
import type { ResourceConfig, ResourceEntity } from "../contracts/resource.js";

/** 按请求目标核对实体身份。读取时仅在字段投影排除编号时允许省略编号。 */
export function confirmResource(
  data: ResourceEntity,
  config: ResourceConfig,
  operation: "read" | "write" | "delete",
  id?: number,
  fields?: string,
) {
  if (!isObject(data)) throw new Error(`Invalid resource ${operation} response.`);
  if (data.id !== undefined || !fields?.trim() || fields.split(/[\s,]+/).includes("id")) {
    assertPositiveId(data.id, "Response id");
    if (id !== undefined && data.id !== id) throw new Error(`Unexpected resource in ${operation} response.`);
  }
  const name = config.type === "post" ? data.type : data.taxonomy;
  if (name !== undefined && name !== config.slug) throw new Error(`Unexpected resource in ${operation} response.`);
  return data;
}
