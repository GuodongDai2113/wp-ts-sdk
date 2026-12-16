import { assertOptionalNonNegativeId } from "../../shared/validation.js";
import { compactObject, isPlainObject, isJsonValue } from "../../shared/objects.js";
import type { ResourceConfig } from "../contracts/resource.js";
import type { ResourceBodyInput } from "../contracts/mutation.js";
import { postBodyFields, taxonomyKeys } from "../post/fields.js";
import { termBodyFields } from "../term/fields.js";
import { buildPostBody } from "../post/body.js";
import { buildTermBody } from "../term/body.js";

/** 写入白名单与字段编码表共用一份定义。 */
const postKeys = new Set([...Object.keys(postBodyFields), ...taxonomyKeys]);
/** 分类项不接受文章专属字段。 */
const termKeys = new Set(Object.keys(termBodyFields));

/** 共用字段校验后交给目标控制器编码，返回与调用方隔离的请求快照。 */
export function buildResourceBody(config: ResourceConfig, input: ResourceBodyInput, create: boolean) {
  if (!isPlainObject(input)) throw new TypeError("Expected resource data.");
  const allowed = config.type === "post" ? postKeys : termKeys;
  const unsupported = Object.keys(input).filter((key) => !allowed.has(key));
  if (input.parent !== undefined && !config.capabilities.hierarchical) unsupported.push("parent");
  if (unsupported.length)
    throw new TypeError("Fields are not supported for " + config.slug + ": " + unsupported.join(", "));
  assertOptionalNonNegativeId(input.parent, "Parent");
  const { meta } = input;
  if (meta !== undefined) {
    if (!isPlainObject(meta)) throw new TypeError("meta must be a JSON object.");
    for (const key of Object.keys(meta)) if (!key.trim()) throw new TypeError("Invalid meta key.");
    if (!isJsonValue(meta)) throw new TypeError("Invalid JSON meta value.");
  }
  for (const key of ["title", "slug", "status", "content", "excerpt", "password", "name", "description"]) {
    const value = Reflect.get(input, key);
    if (value !== undefined && typeof value !== "string") throw new TypeError(key + " must be a string.");
  }
  const encoded = config.type === "post" ? buildPostBody(config, input) : buildTermBody(input, create);
  return structuredClone(compactObject(encoded));
}
