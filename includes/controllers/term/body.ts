import type { TermBody } from "../contracts/mutation.js";
import { termBodyCodec } from "./fields.js";

/** 创建分类项时要求有效名称，局部更新允许省略名称。 */
export function buildTermBody(input: TermBody, create: boolean) {
  if (create && (typeof input.name !== "string" || !input.name.trim()))
    throw new TypeError("Term creation requires a non-blank name.");
  return termBodyCodec.encode(input);
}
