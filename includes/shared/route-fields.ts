import { isPlainObject } from "./objects.js";

const names = new Map(
  Object.entries({
    types: "type",
    statuses: "status",
    taxonomies: "taxonomy",
    "menu-locations": "location",
    themes: "stylesheet",
    plugins: "plugin",
    "font-collections": "slug",
    "icon-collections": "slug",
    "block-renderer": "name",
  }),
);
/** WordPress 会优先读取 JSON、表单与查询参数，禁止重新指定路径中的资源。 */
export function protectRoute(path: string, query?: object, body?: unknown) {
  const [, base = "", suffix = ""] = /^wp\/v2\/([^/]+)(?:\/(.*))?$/.exec(path) ?? [];
  let keys: string[] = [];
  if (/\/revisions(?:\/\d+)?$/.test(path) || /\/autosaves\/\d+$/.test(path)) keys = ["parent", "id"];
  else if (/\/application-passwords(?:\/|$)/.test(path)) keys = ["user_id", "uuid"];
  else if (base === "font-families" && suffix.includes("/font-faces")) keys = ["font_family_id", "id"];
  else if (base === "global-styles" && suffix.startsWith("themes/")) keys = ["stylesheet"];
  else if (base === "block-types" && suffix) keys = ["namespace", "name"];
  else if (base === "icons" && suffix) keys = [suffix.includes("/") ? "name" : "collection"];
  else if (path.startsWith("wp-abilities/v1/categories/")) keys = ["slug"];
  else if (path.startsWith("wp-abilities/v1/abilities/")) keys = ["name"];
  else if (suffix || /\/(?:\d+|autosaves)$/.test(path)) keys = [names.get(base) ?? "id"];
  for (const source of [query, body]) {
    if (!source) continue;
    for (const key of source instanceof FormData ? source.keys() : Object.keys(source)) {
      const root = key.trimStart().split(String.fromCharCode(0))[0].split("[")[0].replace(/[ .]/g, "_");
      if (keys.includes(root) || root === "_method" || root === "rest_route")
        throw new TypeError("Reserved route parameter: " + root);
    }
    if (isPlainObject(source) && typeof source.toJSON === "function")
      throw new TypeError("Unexpected custom serialization.");
  }
}
