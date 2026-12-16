import { fieldCodec } from "../../controllers/internal.js";

import { definitions } from "../definitions.js";
import type { MediaFields, MediaUploadFields } from "./types.js";
import { compactObject, isPlainObject } from "../../shared/objects.js";
import { assertOptionalNonNegativeId } from "../../shared/validation.js";

/** 上传表单与媒体读写接口共享服务端字段名。 */
const codec = fieldCodec(definitions.media.fields);

/** 校验媒体写入字段，阻止额外字段覆盖文件。 */
export function fields(input: MediaFields) {
  if (!isPlainObject(input)) throw new TypeError("Expected media fields.");
  const values = compactObject({ ...input });
  for (const [key, value] of Object.entries(values)) {
    if (key === "post") {
      if (typeof value !== "number") throw new TypeError("Invalid post.");
      assertOptionalNonNegativeId(value, "Post");
    } else if (!["title", "caption", "description", "altText"].includes(key) || typeof value !== "string")
      throw new TypeError("Invalid media field: " + key);
  }
  return values;
}

/** 校验文件名与上传选项，生成保留文件内容和显式布尔值的表单。 */
export function uploadBody(file: Blob, filename: string, input: MediaUploadFields) {
  if (!(file instanceof Blob) || !file.size) throw new TypeError("Expected a non-empty Blob.");
  if (
    typeof filename !== "string" ||
    !filename.trim() ||
    /[\\/]/.test(filename) ||
    Array.from(filename).some((char) => char.charCodeAt(0) < 32) ||
    /^\.{1,2}$/.test(filename)
  )
    throw new TypeError("Invalid filename.");
  if (!isPlainObject(input)) throw new TypeError("Expected media fields.");
  const { generateSubSizes, convertFormat, ...metadata } = input;
  const body = new FormData();
  for (const [key, value] of Object.entries(codec.encode({ generateSubSizes, convertFormat }))) {
    if (value === undefined) continue;
    if (typeof value !== "boolean") throw new TypeError("Invalid upload option: " + key);
    body.set(key, String(value));
  }
  body.set("file", file, filename);
  for (const [key, value] of Object.entries(codec.encode(fields(metadata)))) body.set(key, String(value));
  return body;
}
