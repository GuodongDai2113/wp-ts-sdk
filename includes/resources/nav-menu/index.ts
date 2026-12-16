import { checkedFields, contextQuery, slug, iterateCollection } from "../../controllers/internal.js";
import type { CollectionArgs, ReadContext } from "../../controllers/index.js";

import { definitions } from "../definitions.js";
import type { WordPressContext } from "../../context.js";
import { assertOptionalNonNegativeId, assertPositiveId, assertUniquePositiveIds } from "../../shared/validation.js";

import type { Menu, MenuFields, MenuItem, MenuItemFields, MenuItemQuery, MenuLocation } from "./types.js";
import { menuBody, itemBody } from "./fields.js";
/** 用编号生成单条资源路径。 */
function path(id: number) {
  assertPositiveId(id, "Menu resource id");
  return String(id);
}

/** 经典导航菜单、菜单项与主题位置操作。 */
export function createNavMenuApi({ rest }: WordPressContext) {
  const menuApi = rest.controller(definitions.menus);
  const itemApi = rest.controller(definitions.menuItems);
  const locationApi = rest.controller(definitions.locations);
  const keys = ["page", "perPage", "context", "search"];
  /** 校验资源编号，避免将别的菜单或菜单项当作目标。 */
  function checked<T extends Menu | MenuItem>(row: T, id?: number): T {
    assertPositiveId(row?.id, "Menu resource id");
    if (id !== undefined && row.id !== id) throw new Error("Unexpected menu resource id.");
    return row;
  }
  /** 核心保存菜单后才分配位置，先检查位置可用性，避免位置无效造成部分写入。 */
  async function saveMenu(input: MenuFields, id?: number) {
    const route = id === undefined ? "" : path(id);
    const body = structuredClone(menuBody(input, id === undefined));
    if (body.locations?.length) {
      if (new Set(body.locations).size !== body.locations.length) throw new TypeError("Duplicate menu location.");
      const locations = await locationApi.map<MenuLocation>({ context: "edit" });
      for (const name of body.locations)
        if (!Object.hasOwn(locations, name)) throw new TypeError("Unknown menu location: " + name);
    }
    const saved = checked(await menuApi.post<Menu>(body, route), id);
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
    const row = checked(await itemApi.get<MenuItem>(path(id), { context: "edit", fields: "id,menus,parent" }), id);
    const { menus, parent } = row;
    assertPositiveId(menus, "Menu");
    if (parent === undefined) throw new Error("Missing menu item parent.");
    assertOptionalNonNegativeId(parent, "Parent");
    return { menus, parent };
  }
  /** 在修改父级或所属菜单时沿父链核对菜单编号并拒绝循环，显式零值解除关联。 */
  async function saveItem(input: MenuItemFields, id?: number) {
    const route = id === undefined ? "" : path(id);
    const body = structuredClone(input);
    let { menus, parent } = body;
    if (id !== undefined && (parent || menus !== undefined)) {
      const current = await relation(id);
      // WordPress 不会随父项迁移子项，跨菜单移动前必须确认没有遗留的子项。
      if (menus !== undefined && menus !== current.menus) {
        const siblings = iterateCollection((page) =>
          getMenuItems({ menus: current.menus, page, perPage: 100, context: "edit", status: "any" }),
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
    const saved = checked(await itemApi.post<MenuItem>(body, route), id);
    if (menus !== undefined && saved.menus !== menus) throw new Error("Unexpected menu assignment.");
    if (body.parent !== undefined && saved.parent !== body.parent) throw new Error("Unexpected menu item parent.");
    return saved;
  }
  /** 读取菜单集合，包含空菜单。 */
  async function getMenus(input: CollectionArgs = {}) {
    const result = await menuApi.page<Menu>({ ...checkedFields(input, keys), hideEmpty: false });
    for (const row of result.items) checked(row);
    return result;
  }
  /** 核心默认按照菜单顺序升序返回。 */
  async function getMenuItems(input: MenuItemQuery = {}) {
    const args = checkedFields(input, [
      ...keys,
      "menus",
      "status",
      "menuOrder",
      "include",
      "exclude",
      "order",
      "orderBy",
    ]);
    if (args.menus !== undefined) assertPositiveId(args.menus, "Menu");
    assertOptionalNonNegativeId(args.menuOrder, "Menu order");
    if (args.status !== undefined && !["draft", "publish", "any"].includes(args.status))
      throw new TypeError("Invalid status.");
    for (const key of ["include", "exclude"] as const) {
      if (args[key]?.length === 0) throw new TypeError("Empty " + key);
      assertUniquePositiveIds(args[key], key);
    }
    if (args.order !== undefined && !["asc", "desc"].includes(args.order)) throw new TypeError("Invalid order.");
    if (
      args.orderBy !== undefined &&
      !["menuOrder", "id", "title", "date", "modified", "include", "parent"].includes(args.orderBy)
    )
      throw new TypeError("Invalid orderBy.");
    if (args.orderBy === "include" && !args.include) throw new TypeError("Ordering by include requires include.");
    const result = await itemApi.page<MenuItem>({ ...args });
    for (const row of result.items) {
      checked(row);
      if (args.menus !== undefined && row.menus !== args.menus) throw new Error("Unexpected menu assignment.");
    }
    return result;
  }
  return {
    /** 读取指定导航菜单下的菜单项，保留分页和排序参数。 */
    getNavMenuItems(menu: number, args: Omit<MenuItemQuery, "menus"> = {}) {
      assertPositiveId(menu, "Menu");
      return getMenuItems({ ...args, menus: menu });
    },
    /** 读取主题位置到菜单编号的映射，零表示尚未分配菜单。 */
    async getNavMenuLocations() {
      const locations = await locationApi.map<MenuLocation>({});
      return Object.fromEntries(Object.entries(locations).map(([name, location]) => [name, location.menu]));
    },
    getMenus,
    getMenuItems,
    /** 逐页读取全部菜单。 */
    iterateMenus(input: CollectionArgs = {}) {
      const filters = structuredClone(input);
      return iterateCollection((page) => getMenus({ ...filters, page }), filters.page);
    },
    /** 按条件遍历菜单项。 */
    iterateMenuItems(input: MenuItemQuery = {}) {
      const filters = structuredClone(input);
      return iterateCollection((page) => getMenuItems({ ...filters, page }), filters.page);
    },
    /** 按编号读取菜单。 */
    getMenu: (id: number, context?: ReadContext) =>
      menuApi.get<Menu>(path(id), contextQuery(context)).then((row) => checked(row, id)),
    /** 创建菜单并可同时分配位置。 */
    createMenu: (input: MenuFields & Required<Pick<MenuFields, "name">>) => saveMenu(input),
    /** 局部更新菜单，传入位置数组时替换全部位置。 */
    updateMenu(id: number, input: MenuFields) {
      assertPositiveId(id, "Menu id");
      return saveMenu(input, id);
    },
    /** 经典菜单没有回收站，必须显式确认永久删除。 */
    deleteMenu: (id: number, confirm: true) => menuApi.remove<Menu>(path(id), confirm, { force: true }, id),
    /** 按编号读取菜单项。 */
    getMenuItem: (id: number, context?: ReadContext) =>
      itemApi.get<MenuItem>(path(id), contextQuery(context)).then((row) => checked(row, id)),
    /** 将自定义链接或站点对象加入指定菜单。 */
    createMenuItem: (input: MenuItemFields & Required<Pick<MenuItemFields, "menus">>) => saveItem(itemBody(input)),
    /** 更新菜单项的内容、父级或顺序。 */
    updateMenuItem(id: number, input: MenuItemFields) {
      assertPositiveId(id, "Menu item id");
      return saveItem(itemBody(input, id), id);
    },
    /** 永久删除菜单项。 */
    deleteMenuItem: (id: number, confirm: true) => itemApi.remove<MenuItem>(path(id), confirm, { force: true }, id),
    /** 获取以位置标识为键的菜单分配表。 */
    getMenuLocations: (context?: ReadContext) => locationApi.map<MenuLocation>(contextQuery(context)),
    /** 单独读取一个菜单位置。 */
    getMenuLocation: (location: string, context?: ReadContext) =>
      locationApi.get<MenuLocation>(slug(location), contextQuery(context)),
  };
}
