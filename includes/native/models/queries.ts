import type { NativeQuery, NativeValue } from "../transport.js";
/** 集合接受单个值或 PHP 数组格式，保留插件自定义查询参数。 */
type Filter<T> = T | readonly T[];
type TermFilter = Filter<number> | { terms: Filter<number>; include_children?: boolean; operator?: "AND" | "OR" };
export interface NativeListQuery extends NativeQuery {
  include?: Filter<number>;
  exclude?: Filter<number>;
  slug?: Filter<string>;
}
export interface NativeFontFamilyQuery extends NativeListQuery {
  search_semantics?: "exact";
}
export interface NativeBlockQuery extends NativeContentQuery {
  tax_relation?: "AND" | "OR";
  wp_pattern_category?: TermFilter;
  wp_pattern_category_exclude?: TermFilter;
}
export interface NativeContentQuery extends NativeListQuery {
  search_semantics?: "exact";
  after?: string;
  before?: string;
  modified_before?: string;
  modified_after?: string;
  author?: Filter<number>;
  author_exclude?: Filter<number>;
  status?: Filter<string>;
  search_columns?: Filter<string>;
  parent?: Filter<number>;
  parent_exclude?: Filter<number>;
  menu_order?: number;
}
export interface NativePostQuery extends NativeContentQuery {
  categories?: TermFilter;
  categories_exclude?: TermFilter;
  tags?: TermFilter;
  tags_exclude?: TermFilter;
  tax_relation?: "AND" | "OR";
  sticky?: boolean;
  ignore_sticky?: boolean;
  format?: Filter<string>;
}
export interface NativeMediaQuery extends NativeContentQuery {
  media_type?: Filter<string>;
  mime_type?: Filter<string>;
}
export interface NativeUserQuery extends NativeListQuery {
  roles?: Filter<string>;
  capabilities?: Filter<string>;
  who?: string;
  has_published_posts?: boolean | Filter<string>;
  search_columns?: Filter<string>;
}
export interface NativeTermQuery extends NativeListQuery {
  hide_empty?: boolean;
  post?: number;
  parent?: number;
}
export interface NativeCommentQuery extends NativeListQuery {
  post?: Filter<number>;
  parent?: Filter<number>;
  parent_exclude?: Filter<number>;
  author?: Filter<number>;
  author_exclude?: Filter<number>;
  author_email?: string;
  after?: string;
  before?: string;
  status?: Filter<string>;
  type?: string;
  password?: string;
}
export interface NativeSearchQuery extends NativeListQuery {
  type?: string;
  subtype?: Filter<string>;
}
export interface NativeTemplateQuery extends NativeQuery {
  wp_id?: number;
  area?: string;
  post_type?: string;
}
export interface NativeEntityQuery extends NativeQuery {
  kind: string;
  name: string;
}
export interface NativeThemeQuery extends NativeQuery {
  status?: Filter<"active" | "inactive">;
}
export interface NativePluginQuery extends NativeQuery {
  status?: Filter<"active" | "inactive" | "network-active">;
}
export interface NativeWidgetQuery extends NativeQuery {
  sidebar?: string;
}
export interface NativeRenderQuery extends NativeQuery {
  attributes?: Record<string, NativeValue>;
  post_id?: number;
  context?: "edit";
}
export interface NativeMenuItemQuery extends NativeContentQuery {
  tax_relation?: "AND" | "OR";
  menus?: TermFilter;
  menus_exclude?: TermFilter;
}
export interface NativeUserDeletion extends NativeQuery {
  force: true;
  /** false 表示同时删除该用户的内容。 */ reassign: number | false;
}
