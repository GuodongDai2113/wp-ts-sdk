import { isPlainObject } from "../../shared/objects.js";
import { checkedFields, slug } from "../../controllers/internal.js";

import type { MenuFields, MenuItemFields } from "./types.js";
import { assertOptionalNonNegativeId, assertPositiveId } from "../../shared/validation.js";
/** 校验菜单或菜单项的简单字段，防止非预期属性进入请求。 */
function checkValues(input: object) {
  for (const [key, value] of Object.entries(input)) {
    if (key === "meta") {
      if (isPlainObject(value)) continue;
    } else if (["locations", "xfn", "classes"].includes(key)) {
      if (Array.isArray(value) && value.every((v) => typeof v === "string" && v.trim())) continue;
    } else if (["menus", "objectId", "parent", "menuOrder"].includes(key)) {
      assertOptionalNonNegativeId(value, key);
      continue;
    } else if (typeof value === (key === "autoAdd" ? "boolean" : "string")) continue;
    throw new TypeError("Invalid menu field: " + key);
  }
}

/** 校验菜单声明，新建时名称必填。 */
export function menuBody(input: MenuFields, create = false) {
  const body = checkedFields(input, ["name", "description", "slug", "locations", "autoAdd"]);
  checkValues(body);
  if ((create || body.name !== undefined) && !body.name?.trim()) throw new TypeError("Missing menu name.");
  return body;
}

/** 按链接来源校验创建参数，更新允许只提交发生变化的字段。 */
export function itemBody(input: MenuItemFields, id?: number) {
  const body = checkedFields(input, [
    "meta",
    "menus",
    "type",
    "object",
    "objectId",
    "title",
    "url",
    "parent",
    "menuOrder",
    "status",
    "target",
    "attrTitle",
    "description",
    "classes",
    "xfn",
  ]);
  checkValues(body);
  if (body.menus !== undefined || id === undefined) assertPositiveId(body.menus, "Menu");
  if (id !== undefined && id === body.parent) throw new TypeError("A menu item cannot be its own parent.");
  if (body.status !== undefined && !["draft", "publish"].includes(body.status)) throw new TypeError("Invalid status.");
  if (body.target !== undefined && !["", "_blank"].includes(body.target)) throw new TypeError("Invalid target.");
  if (body.type !== undefined && !["post_type", "taxonomy", "custom", "post_type_archive"].includes(body.type))
    throw new TypeError("Invalid menu item type.");
  if (id === undefined) {
    if (!body.type || body.type === "custom") {
      if (!body.title?.trim() || !body.url?.trim()) throw new TypeError("Custom links require title and URL.");
    } else {
      if (body.type !== "post_type_archive") assertPositiveId(body.objectId, "Object id");
      if (body.object !== undefined || body.type === "post_type_archive") slug(body.object ?? "");
    }
  }
  return body;
}
