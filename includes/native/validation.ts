import { checkPagination } from "../shared/query.js";
import { isPlainObject } from "../shared/objects.js";
import { protectRoute } from "../shared/route-fields.js";
import type { NativeQuery } from "./transport.js";

/** 核心集合的创建参数与更新参数不同，仅在相应操作上检查必填项。 */
const required = new Map(
  Object.entries({
    users: ["username", "email", "password"],
    categories: ["name"],
    tags: ["name"],
    menus: ["name"],
    wp_pattern_category: ["name"],
    templates: ["slug"],
    "template-parts": ["slug"],
    plugins: ["slug"],
    widgets: ["sidebar"],
  }),
);
export function validateNative(method: string, path: string, query?: NativeQuery, body?: object) {
  if (query !== undefined && !isPlainObject(query)) throw new TypeError("Expected a query object.");
  if (body !== undefined && !(body instanceof FormData) && !isPlainObject(body))
    throw new TypeError("Expected a REST object or FormData.");
  protectRoute(path, query, body);
  checkPagination(query?.per_page, query?.page, query?.offset);
  if (query?.force !== undefined && typeof query.force !== "boolean")
    throw new TypeError("Expected a boolean force flag.");
  if (method === "DELETE" && /^wp\/v2\/users\/(me|\d+)$/.test(path)) {
    const target = query?.reassign;
    if (
      query?.force !== true ||
      (target !== false &&
        (typeof target !== "number" || !Number.isSafeInteger(target) || target < 1 || path.endsWith("/" + target)))
    )
      throw new TypeError("User deletion requires force=true and a different reassign ID or false.");
  }
  const route = path.replace(/^wp\/v2\//, "");
  let fields: string[] = [];
  if (method === "POST") {
    if (!body) throw new TypeError("Missing request body.");
    fields = required.get(route) ?? [];
    if (/^font-families(?:\/\d+)?$/.test(route)) fields = ["font_family_settings"];
    if (route.endsWith("/font-faces")) fields = ["font_face_settings"];
    if (route.includes("/application-passwords")) fields = ["name"];
    if (route.startsWith("plugins/")) fields = ["status"];
    if (/^media\/\d+\/edit$/.test(route)) fields = ["src"];
    if (/^media\/\d+\/sideload$/.test(route)) fields = ["image_size"];
    if (route === "media" || fields.includes("image_size")) {
      if (body instanceof FormData) {
        if (!(body.get("file") instanceof Blob)) throw new TypeError("Missing upload file.");
      } else if (route === "media") fields = ["url"];
      else throw new TypeError("Expected a multipart upload.");
    }
  } else if (method === "GET") {
    if (["view-config", "entity-fields", "entity-actions"].includes(route)) fields = ["kind", "name"];
    if (route === "block-directory/search") fields = ["term"];
    if (["templates/lookup", "template-parts/lookup"].includes(route)) fields = ["slug"];
  }
  const source = method === "GET" ? query : body;
  for (const key of fields) {
    const value = source instanceof FormData ? source.get(key) : (source as Record<string, unknown>)?.[key];
    if (typeof value !== "string" || !value.trim()) throw new TypeError("Missing required field: " + key);
  }
}
