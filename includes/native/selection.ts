import type * as M from "./models.js";
/** 按核心模型的字段集合匹配上下文，约束隐藏字段必须真实存在。 */
type Excluded<T, Model, C, EditOnly extends keyof Model, NonEmbed extends keyof Model> = [
  keyof T,
  keyof Model,
] extends [keyof Model, keyof T]
  ? EditOnly | (C extends "embed" ? NonEmbed : never)
  : never;

type Hidden<T, C> =
  | Excluded<
      T,
      M.NativePost,
      C,
      "password" | "permalink_template" | "generated_slug",
      | "date_gmt"
      | "guid"
      | "modified"
      | "modified_gmt"
      | "status"
      | "class_list"
      | "content"
      | "comment_status"
      | "ping_status"
      | "format"
      | "meta"
      | "sticky"
      | "template"
      | "categories"
      | "tags"
    >
  | Excluded<
      T,
      M.NativePage,
      C,
      "password" | "permalink_template" | "generated_slug",
      | "date_gmt"
      | "guid"
      | "modified"
      | "modified_gmt"
      | "status"
      | "class_list"
      | "parent"
      | "content"
      | "comment_status"
      | "ping_status"
      | "menu_order"
      | "meta"
      | "template"
    >
  | Excluded<
      T,
      M.NativeUser,
      C,
      | "username"
      | "first_name"
      | "last_name"
      | "email"
      | "locale"
      | "nickname"
      | "registered_date"
      | "roles"
      | "capabilities"
      | "extra_capabilities",
      "meta"
    >
  | Excluded<
      T,
      M.NativeMedia,
      C,
      | "permalink_template"
      | "generated_slug"
      | "edit_root"
      | "missing_image_sizes"
      | "exif_orientation"
      | "image_quality"
      | "image_output_format"
      | "image_save_progressive",
      | "date_gmt"
      | "guid"
      | "modified"
      | "modified_gmt"
      | "status"
      | "class_list"
      | "comment_status"
      | "ping_status"
      | "meta"
      | "template"
      | "description"
      | "post"
      | "filename"
      | "filesize"
    >
  | Excluded<
      T,
      M.NativeComment,
      C,
      "author_email" | "author_ip" | "author_user_agent",
      "date_gmt" | "post" | "status" | "reaction_summary" | "meta"
    >
  | Excluded<
      T,
      M.NativeBlock,
      C,
      "password",
      | "date_gmt"
      | "guid"
      | "modified"
      | "modified_gmt"
      | "status"
      | "content"
      | "meta"
      | "template"
      | "wp_pattern_category"
    >
  | Excluded<T, M.NativeNavigation, C, "password", "date_gmt" | "guid" | "modified" | "modified_gmt" | "template">
  | Excluded<T, M.NativeTemplate, C, never, "modified" | "date">
  | Excluded<T, M.NativeTemplatePart, C, never, "modified" | "date">
  | Excluded<T, M.NativeMenu, C, never, "description" | "meta" | "locations" | "auto_add">
  | Excluded<T, M.NativeTerm, C, never, "count" | "description" | "meta">
  | Excluded<T, M.NativeCategory, C, never, "count" | "description" | "parent" | "meta">
  | Excluded<T, M.NativeMenuItem, C, never, "menus" | "meta">
  | Excluded<T, M.NativeWidget, C, "rendered_form" | "instance" | "form_data", never>;
type PublicText<T> = T extends { rendered?: string; raw?: string } ? Omit<T, "raw" | "block_version"> : T;
type Visible<T, Q> = Q extends { context: infer C extends "view" | "embed" }
  ? {
      [K in keyof T as K extends Hidden<T, C> ? never : K]: K extends
        "title" | "excerpt" | "content" | "guid" | "caption" | "description"
        ? PublicText<T[K]>
        : T[K];
    }
  : T;
type Root<S> = S extends `${infer K}.${string}` ? K : S;
type SelectFields<T, S> = string extends S ? T : [S] extends [never] ? T : Pick<T, Extract<Root<S>, keyof T>>;
export type NativeSelection<T, Q> = Q extends { _fields: readonly (infer S)[] }
  ? SelectFields<Visible<T, Q>, S>
  : Visible<T, Q>;
export type NativeListSelection<L, Q> = L extends (infer T)[] ? NativeSelection<T, Q>[] : L;
