import type { RestRequester } from "../../client/index.js";
import {
  checkedFields,
  contextQuery,
  endpoints,
  slug,
  type CollectionArgs,
  type ReadContext,
} from "../rest/endpoints.js";
import { assertOptionalNonNegativeId, assertPositiveId, assertUniquePositiveIds } from "../shared/validation.js";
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
  /** 指定要返回的菜单项编号。 */
  include?: number[];
  /** 排除指定菜单项。 */
  exclude?: number[];
  /** 排序字段，默认按菜单顺序。 */
  orderby?: "menu_order" | "id" | "title" | "date" | "modified" | "include" | "parent";
  /** 默认升序，支持倒序读取。 */
  order?: "asc" | "desc";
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
  /** 校验资源编号，避免将别的菜单或菜单项当作目标。 */
  function checked<T extends Menu | MenuItem>(row: T, id?: number): T {
    assertPositiveId(row?.id, "Menu resource id");
    if (id !== undefined && row.id !== id) throw new Error("Unexpected menu resource id.");
    return row;
  }
  /** 核心保存菜单后才分配位置，先检查位置可用性，避免位置无效造成部分写入。 */
  async function saveMenu(input: MenuFields, id?: number) {
    const route = id === undefined ? "menus" : path("menus", id);
    const body = structuredClone(menuBody(input, id === undefined));
    if (body.locations?.length) {
      if (new Set(body.locations).size !== body.locations.length) throw new TypeError("Duplicate menu location.");
      const locations = await api.map<MenuLocation>("menu-locations", { context: "edit" });
      for (const name of body.locations)
        if (!Object.hasOwn(locations, name)) throw new TypeError("Unknown menu location: " + name);
    }
    const saved = checked(await api.object<Menu>(route, undefined, body), id);
    if (
      body.locations !== undefined &&
      (!Array.isArray(saved.locations) ||
        saved.locations.length !== body.locations.length ||
        body.locations.some((name) => !saved.locations?.includes(name)))
    )
      throw new Error("Unexpected menu locations.");
    return saved;
  }
  /** 只读取核对父级关系必需的字段，不能确认归属时终止写入。 */
  async function relation(id: number) {
    const row = checked(
      await api.object<MenuItem>(path("menu-items", id), { context: "edit", _fields: "id,menus,parent" }),
      id,
    );
    const { menus, parent } = row;
    assertPositiveId(menus, "Menu");
    if (parent === undefined) throw new Error("Missing menu item parent.");
    assertOptionalNonNegativeId(parent, "Parent");
    return { menus, parent };
  }
  /** 在修改父级或所属菜单时沿父链核对菜单编号并拒绝循环，显式零值解除关联。 */
  async function saveItem(input: MenuItemFields, id?: number) {
    const route = id === undefined ? "menu-items" : path("menu-items", id);
    const body = structuredClone(input);
    let { menus, parent } = body;
    if (id !== undefined && (parent || menus !== undefined)) {
      const current = await relation(id);
      // WordPress 不会随父项迁移子项，跨菜单移动前必须确认没有遗留的子项。
      if (menus !== undefined && menus !== current.menus) {
        const siblings = iterateCollection((page) =>
          get_menu_items({ menus: current.menus, page, per_page: 100, context: "edit", status: "any" }),
        );
        for await (const sibling of siblings)
          if (sibling.parent === id) throw new TypeError("Move child menu items first.");
      }
      menus ??= current.menus;
      parent ??= current.parent;
    }
    const seen = new Set<number>();
    if (id !== undefined) seen.add(id);
    while (parent) {
      if (seen.has(parent)) throw new TypeError("Menu item parent cycle.");
      seen.add(parent);
      const ancestor = await relation(parent);
      if (ancestor.menus !== menus) throw new TypeError("Menu item parent belongs to another menu.");
      parent = ancestor.parent;
    }
    const saved = checked(await api.object<MenuItem>(route, undefined, body), id);
    if (menus !== undefined && saved.menus !== menus) throw new Error("Unexpected menu assignment.");
    if (body.parent !== undefined && saved.parent !== body.parent) throw new Error("Unexpected menu item parent.");
    return saved;
  }
  /** 读取菜单集合，包含空菜单。 */
  async function get_menus(input: CollectionArgs = {}) {
    const result = await api.page<Menu>("menus", { ...checkedFields(input, keys), hide_empty: false });
    for (const row of result.items) checked(row);
    return result;
  }
  /** 核心默认按照菜单顺序升序返回。 */
  async function get_menu_items(input: MenuItemQuery = {}) {
    const args = checkedFields(input, [
      ...keys,
      "menus",
      "status",
      "menu_order",
      "include",
      "exclude",
      "order",
      "orderby",
    ]);
    if (args.menus !== undefined) assertPositiveId(args.menus, "Menu");
    assertOptionalNonNegativeId(args.menu_order, "Menu order");
    if (args.status !== undefined && !["draft", "publish", "any"].includes(args.status))
      throw new TypeError("Invalid status.");
    for (const key of ["include", "exclude"] as const) {
      if (args[key]?.length === 0) throw new TypeError("Empty " + key);
      assertUniquePositiveIds(args[key], key);
    }
    if (args.order !== undefined && !["asc", "desc"].includes(args.order)) throw new TypeError("Invalid order.");
    if (
      args.orderby !== undefined &&
      !["menu_order", "id", "title", "date", "modified", "include", "parent"].includes(args.orderby)
    )
      throw new TypeError("Invalid orderby.");
    if (args.orderby === "include" && !args.include) throw new TypeError("Ordering by include requires include.");
    const result = await api.page<MenuItem>("menu-items", { ...args });
    for (const row of result.items) {
      checked(row);
      if (args.menus !== undefined && row.menus !== args.menus) throw new Error("Unexpected menu assignment.");
    }
    return result;
  }
  return {
    get_menus,
    get_menu_items,
    /** 逐页读取全部菜单。 */
    iterate_menus(input: CollectionArgs = {}) {
      const filters = structuredClone(input);
      return iterateCollection((page) => get_menus({ ...filters, page }), filters.page);
    },
    /** 按条件遍历菜单项。 */
    iterate_menu_items(input: MenuItemQuery = {}) {
      const filters = structuredClone(input);
      return iterateCollection((page) => get_menu_items({ ...filters, page }), filters.page);
    },
    /** 按编号读取菜单。 */
    get_menu: (id: number, context?: ReadContext) =>
      api.object<Menu>(path("menus", id), contextQuery(context)).then((row) => checked(row, id)),
    /** 创建菜单并可同时分配位置。 */
    create_menu: (input: MenuFields & Required<Pick<MenuFields, "name">>) => saveMenu(input),
    /** 局部更新菜单，传入位置数组时替换全部位置。 */
    update_menu(id: number, input: MenuFields) {
      assertPositiveId(id, "Menu id");
      return saveMenu(input, id);
    },
    /** 经典菜单没有回收站，必须显式确认永久删除。 */
    delete_menu: (id: number, confirm: true) => api.remove<Menu>(path("menus", id), confirm, { force: true }, id),
    /** 按编号读取菜单项。 */
    get_menu_item: (id: number, context?: ReadContext) =>
      api.object<MenuItem>(path("menu-items", id), contextQuery(context)).then((row) => checked(row, id)),
    /** 将自定义链接或站点对象加入指定菜单。 */
    create_menu_item: (input: MenuItemFields & Required<Pick<MenuItemFields, "menus">>) => saveItem(itemBody(input)),
    /** 更新菜单项的内容、父级或顺序。 */
    update_menu_item(id: number, input: MenuItemFields) {
      assertPositiveId(id, "Menu item id");
      return saveItem(itemBody(input, id), id);
    },
    /** 永久删除菜单项。 */
    delete_menu_item: (id: number, confirm: true) =>
      api.remove<MenuItem>(path("menu-items", id), confirm, { force: true }, id),
    /** 获取以位置标识为键的菜单分配表。 */
    get_menu_locations: (context?: ReadContext) => api.map<MenuLocation>("menu-locations", contextQuery(context)),
    /** 单独读取一个菜单位置。 */
    get_menu_location: (location: string, context?: ReadContext) =>
      api.object<MenuLocation>("menu-locations/" + slug(location), contextQuery(context)),
  };
}
