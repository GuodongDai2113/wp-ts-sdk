import type { CollectionArgs } from "../../controllers/index.js";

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
  autoAdd?: boolean;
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
  /** 站点公开的菜单项元数据。 */
  meta?: Record<string, unknown>;
  /** 目标菜单编号，写入时为单个整数。 */
  menus?: number;
  /** 链接来源。 */
  type?: "custom" | "post_type" | "taxonomy" | "post_type_archive";
  /** 关联文章类型或分类法标识。 */
  object?: string;
  /** 关联对象编号。 */
  objectId?: number;
  /** 链接标题。 */
  title?: string;
  /** 自定义链接地址。 */
  url?: string;
  /** 上级菜单项编号，零表示顶级。 */
  parent?: number;
  /** 菜单项顺序。 */
  menuOrder?: number;
  /** 菜单项发布状态。 */
  status?: "publish" | "draft";
  /** 链接的打开目标。 */
  target?: "_blank" | "";
  /** 链接标题属性。 */
  attrTitle?: string;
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
  orderBy?: "menuOrder" | "id" | "title" | "date" | "modified" | "include" | "parent";
  /** 默认升序，支持倒序读取。 */
  order?: "asc" | "desc";
  /** 限定所属菜单。 */
  menus?: number;
  /** 限定发布状态。 */
  status?: "draft" | "publish" | "any";
  /** 限定排序位置。 */
  menuOrder?: number;
}
