import type {
  NativeObject,
  NativeLinks,
  NativeTextInput,
  NativePostStatus,
  NativeWidgetInstance,
  NativeFamilySettings,
  NativeFaceSettings,
} from "./common.js";
import type { NativeSettings } from "./site.js";
import type { NativeWidget } from "./editor.js";
/** 写入字段和响应结构分开，禁止把只读属性误认为提交参数。 */

export type NativePostFields = {
  date?: string | null;
  date_gmt?: string | null;
  slug?: string;
  status?: NativePostStatus;
  password?: string;
  title?: NativeTextInput;
  content?: NativeTextInput;
  author?: number;
  excerpt?: NativeTextInput;
  featured_media?: number;
  comment_status?: "open" | "closed";
  ping_status?: "open" | "closed";
  format?: string;
  meta?: NativeObject;
  sticky?: boolean;
  template?: string;
  categories?: number[];
  tags?: number[];
};

export type NativePageFields = {
  date?: string | null;
  date_gmt?: string | null;
  slug?: string;
  status?: NativePostStatus;
  password?: string;
  parent?: number;
  title?: NativeTextInput;
  content?: NativeTextInput;
  author?: number;
  excerpt?: NativeTextInput;
  featured_media?: number;
  comment_status?: "open" | "closed";
  ping_status?: "open" | "closed";
  menu_order?: number;
  meta?: NativeObject;
  template?: string;
};

export type NativeMediaFields = {
  date?: string | null;
  date_gmt?: string | null;
  slug?: string;
  status?: string;
  title?: NativeTextInput;
  author?: number;
  featured_media?: number;
  comment_status?: "open" | "closed";
  ping_status?: "open" | "closed";
  meta?: NativeObject;
  template?: string;
  alt_text?: string;
  caption?: NativeTextInput;
  description?: NativeTextInput;
  post?: number | null;
};

export type NativeUserFields = {
  username?: string;
  name?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  url?: string;
  description?: string;
  locale?: string;
  nickname?: string;
  slug?: string;
  roles?: string[];
  password?: string;
  meta?: NativeObject;
};

export type NativeCommentFields = {
  author?: number;
  author_email?: string;
  author_ip?: string;
  author_name?: string;
  author_url?: string;
  author_user_agent?: string;
  content?: NativeTextInput;
  date?: string;
  date_gmt?: string;
  parent?: number;
  post?: number;
  status?: "approved" | "approve" | "hold" | "unapproved" | "spam" | "trash";
  meta?: NativeObject;
};

export type NativeTemplateFields = {
  slug?: string;
  theme?: string;
  type?: string;
  content?: NativeTextInput;
  title?: NativeTextInput;
  description?: string;
  status?: NativePostStatus;
  author?: number;
};

export type NativeTemplatePartFields = {
  slug?: string;
  theme?: string;
  type?: string;
  content?: NativeTextInput;
  title?: NativeTextInput;
  description?: string;
  status?: NativePostStatus;
  author?: number;
  area?: string;
};

export type NativeMenuItemFields = {
  title?: NativeTextInput;
  type?: "custom" | "taxonomy" | "post_type" | "post_type_archive";
  status?: NativePostStatus;
  parent?: number;
  attr_title?: string;
  classes?: string[];
  description?: string;
  menu_order?: number;
  object?: string;
  object_id?: number;
  target?: "" | "_blank";
  url?: string;
  xfn?: string[];
  menus?: number;
  meta?: NativeObject;
};

export type NativeMenuFields = {
  description?: string;
  name?: string;
  slug?: string;
  meta?: NativeObject;
  locations?: string[];
  auto_add?: boolean;
};

export type NativeBlockFields = {
  date?: string | null;
  date_gmt?: string | null;
  slug?: string;
  status?: NativePostStatus;
  password?: string;
  title?: NativeTextInput;
  content?: NativeTextInput;
  author?: number;
  excerpt?: NativeTextInput;
  meta?: NativeObject;
  template?: string;
  wp_pattern_category?: number[];
};

export type NativeNavigationFields = {
  date?: string | null;
  date_gmt?: string | null;
  slug?: string;
  status?: NativePostStatus;
  password?: string;
  title?: NativeTextInput;
  content?: NativeTextInput;
  template?: string;
};

export type NativeTermFields = {
  description?: string;
  name?: string;
  slug?: string;
  meta?: NativeObject;
};

export type NativeCategoryFields = {
  description?: string;
  name?: string;
  slug?: string;
  parent?: number;
  meta?: NativeObject;
};

export type NativeSettingsFields = Omit<NativeSettings, keyof NativeLinks>;

export type NativePluginFields = {
  slug?: string;
  status?: "active" | "inactive" | "network-active";
};

export type NativeGlobalStylesFields = {
  styles?: NativeObject;
  settings?: NativeObject;
  title?: NativeTextInput;
};

export type NativeSidebarFields = {
  widgets?: (string | NativeWidget)[];
};

export type NativeWidgetFields = {
  id_base?: string;
  sidebar?: string;
  instance?: NativeWidgetInstance;
  form_data?: string;
};

export type NativeFontFamilyFields = {
  theme_json_version?: number;
  font_family_settings: string | NativeFamilySettings;
};

export type NativeFontFaceFields = {
  theme_json_version?: number;
  font_face_settings: string | NativeFaceSettings;
};

/** 创建端点要求的字段仅在创建时必填，更新保留部分写入语义。 */
export type NativeCreate<T, K extends keyof T> = T & Required<Pick<T, K>>;
export type NativeUserCreate = NativeCreate<NativeUserFields, "username" | "email" | "password">;
export type NativeUserUpdate = Omit<NativeUserFields, "username">;
export type NativeMediaCreate =
  FormData | (NativeMediaFields & { url: string; generate_sub_sizes?: boolean; convert_format?: boolean });
export type NativePluginUpdate = Required<Pick<NativePluginFields, "status">>;
/** 删除后可能返回回收站中的记录或永久删除前的快照。 */
export type NativeDeletion<T> = T | { deleted: true; previous: T };
