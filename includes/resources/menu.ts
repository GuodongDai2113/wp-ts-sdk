import type { RestRequester } from "../../core/index.js";
import {
  checkedFields,
  contextQuery,
  endpoints,
  slug,
  type CollectionArgs,
  type ReadContext,
} from "../rest/endpoints.js";
import { assertOptionalNonNegativeId, assertPositiveId } from "../shared/validation.js";
import { iterateCollection } from "../rest/iterate.js";

/** 经典菜单可修改的字段。 */
export interface MenuFields {
  /** 菜单名称。 */
  name?: string;
  /** 固定链接别名。 */
  slug?: string;
  /** 菜单描述。 */
  description?: string;
  /** 完整的位置列表，空数组解除全部位置。 */
  locations?: string[];
  /** 是否自动加入新建的顶级页面。 */
  auto_add?: boolean;
}

/** 菜单响应。 */
export interface Menu extends MenuFields {
  /** 菜单编号。 */
  id: number;
  /** 菜单项总数。 */
  count?: number;
}

/** 主题注册的菜单位置。 */
export interface MenuLocation {
  /** 位置标识。 */
  name: string;
  /** 位置说明。 */
  description?: string;
  /** 分配的菜单编号，零表示未分配。 */
  menu: number;
}

/** 经典菜单项可修改的属性。 */
export interface MenuItemFields {
  /** 目标菜单编号，写入时为单个整数。 */
  menus?: number;
  /** 链接来源。 */
  type?: "custom" | "post_type" | "taxonomy" | "post_type_archive";
  /** 关联文章类型或分类法标识。 */
  object?: string;
  /** 关联对象编号。 */
  object_id?: number;
  /** 链接标题。 */
  title?: string;
  /** 自定义链接地址。 */
  url?: string;
  /** 上级菜单项编号，零表示顶级。 */
  parent?: number;
  /** 菜单项顺序。 */
  menu_order?: number;
  /** 菜单项发布状态。 */
  status?: "publish" | "draft";
  /** 链接的打开目标。 */
  target?: "_blank" | "";
  /** 链接标题属性。 */
  attr_title?: string;
  /** 菜单项描述。 */
  description?: string;
  /** 样式类名列表。 */
  classes?: string[];
  /** 链接关系列表。 */
  xfn?: string[];
}

/** 菜单项读取结果，标题区分原文和渲染文本。 */
export interface MenuItem extends Omit<MenuItemFields, "title"> {
  /** 菜单项编号。 */
  id: number;
  /** 链接显示名称。 */
  title?: { /** 原始标题。 */ raw?: string; /** 渲染标题。 */ rendered?: string };
  /** 关联目标是否失效。 */
  invalid?: boolean;
}

/** 菜单项集合的筛选条件。 */
export interface MenuItemQuery extends CollectionArgs {
  /** 限定所属菜单。 */
  menus?: number;
  /** 限定发布状态。 */
  status?: "draft" | "publish" | "any";
  /** 限定排序位置。 */
  menu_order?: number;
}

/** 校验菜单或菜单项的简单字段，防止非预期属性进入请求。 */
function checkValues(input: object) {
  for (const [key, value] of Object.entries(input)) {
    if (["locations", "xfn", "classes"].includes(key)) {
      if (Array.isArray(value) && value.every((v) => typeof v === "string" && v.trim())) continue;
    } else if (["menus", "object_id", "parent", "menu_order"].includes(key)) {
      assertOptionalNonNegativeId(value, key);
      continue;
    } else if (typeof value === (key === "auto_add" ? "boolean" : "string")) continue;
    throw new TypeError("Invalid menu field: " + key);
  }
}

/** 校验菜单声明，新建时名称必填。 */
function menuBody(input: MenuFields, create = false) {
  const body = checkedFields(input, ["name", "description", "slug", "locations", "auto_add"]);
  checkValues(body);
  if ((create || body.name !== undefined) && !body.name?.trim()) throw new TypeError("Missing menu name.");
  return body;
}

/** 按链接来源校验创建参数，更新允许只提交发生变化的字段。 */
function itemBody(input: MenuItemFields, id?: number) {
  const body = checkedFields(input, [
    "menus",
    "type",
    "object",
    "object_id",
    "title",
    "url",
    "parent",
    "menu_order",
    "status",
    "target",
    "attr_title",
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
      if (body.type !== "post_type_archive") assertPositiveId(body.object_id, "Object id");
      if (body.object !== undefined || body.type === "post_type_archive") slug(body.object ?? "");
    }
  }
  return body;
}

/** 用编号生成单条资源路径。 */
function path(base: string, id: number) {
  assertPositiveId(id, "Menu resource id");
  return base + "/" + id;
}

/** 经典导航菜单、菜单项与主题位置操作。 */
export function createMenuApi(client: RestRequester) {
  const api = endpoints(client);
  const keys = ["page", "per_page", "context", "search"];
  /** 读取菜单集合，包含空菜单。 */
  function get_menus(input: CollectionArgs = {}) {
    return api.page<Menu>("menus", { ...checkedFields(input, keys), hide_empty: false });
  }
  /** 核心默认按照菜单顺序升序返回。 */
  function get_menu_items(input: MenuItemQuery = {}) {
    const args = checkedFields(input, [...keys, "menus", "status", "menu_order"]);
    if (args.menus !== undefined) assertPositiveId(args.menus, "Menu");
    assertOptionalNonNegativeId(args.menu_order, "Menu order");
    if (args.status !== undefined && !["draft", "publish", "any"].includes(args.status))
      throw new TypeError("Invalid status.");
    return api.page<MenuItem>("menu-items", { ...args });
  }
  return {
    get_menus,
    get_menu_items,
    /** 逐页读取全部菜单。 */
    iterate_menus(input: CollectionArgs = {}) {
      const filters = { ...input };
      return iterateCollection((page) => get_menus({ ...filters, page }), filters.page);
    },
    /** 按条件遍历菜单项。 */
    iterate_menu_items(input: MenuItemQuery = {}) {
      const filters = { ...input };
      return iterateCollection((page) => get_menu_items({ ...filters, page }), filters.page);
    },
    /** 按编号读取菜单。 */
    get_menu: (id: number, context?: ReadContext) => api.object<Menu>(path("menus", id), contextQuery(context)),
    /** 创建菜单并可同时分配位置。 */
    create_menu: (input: MenuFields & Required<Pick<MenuFields, "name">>) =>
      api.object<Menu>("menus", undefined, menuBody(input, true)),
    /** 局部更新菜单，传入位置数组时替换全部位置。 */
    update_menu: (id: number, input: MenuFields) => api.object<Menu>(path("menus", id), undefined, menuBody(input)),
    /** 经典菜单没有回收站，必须显式确认永久删除。 */
    delete_menu: (id: number, confirm: true) => api.remove<Menu>(path("menus", id), confirm, { force: true }),
    /** 按编号读取菜单项。 */
    get_menu_item: (id: number, context?: ReadContext) =>
      api.object<MenuItem>(path("menu-items", id), contextQuery(context)),
    /** 将自定义链接或站点对象加入指定菜单。 */
    create_menu_item: (input: MenuItemFields & Required<Pick<MenuItemFields, "menus">>) =>
      api.object<MenuItem>("menu-items", undefined, itemBody(input)),
    /** 更新菜单项的内容、父级或顺序。 */
    update_menu_item: (id: number, input: MenuItemFields) =>
      api.object<MenuItem>(path("menu-items", id), undefined, itemBody(input, id)),
    /** 永久删除菜单项。 */
    delete_menu_item: (id: number, confirm: true) =>
      api.remove<MenuItem>(path("menu-items", id), confirm, { force: true }),
    /** 获取以位置标识为键的菜单分配表。 */
    get_menu_locations: (context?: ReadContext) => api.map<MenuLocation>("menu-locations", contextQuery(context)),
    /** 单独读取一个菜单位置。 */
    get_menu_location: (location: string, context?: ReadContext) =>
      api.object<MenuLocation>("menu-locations/" + slug(location), contextQuery(context)),
  };
}
