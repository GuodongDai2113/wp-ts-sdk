import type { NativeObject, NativeLinks, NativeText, NativeMediaDetails } from "./common.js";
export interface NativePost extends NativeLinks {
  date?: string | null;
  date_gmt?: string | null;
  guid?: NativeText;
  id?: number;
  link?: string;
  modified?: string;
  modified_gmt?: string;
  slug?: string;
  status?: string;
  type?: string;
  password?: string;
  permalink_template?: string;
  generated_slug?: string;
  class_list?: string[];
  title?: NativeText;
  content?: NativeText;
  author?: number;
  excerpt?: NativeText;
  featured_media?: number;
  comment_status?: "open" | "closed";
  ping_status?: "open" | "closed";
  format?: string;
  meta?: NativeObject;
  sticky?: boolean;
  template?: string;
  categories?: number[];
  tags?: number[];
}

export interface NativePage extends NativeLinks {
  date?: string | null;
  date_gmt?: string | null;
  guid?: NativeText;
  id?: number;
  link?: string;
  modified?: string;
  modified_gmt?: string;
  slug?: string;
  status?: string;
  type?: string;
  password?: string;
  permalink_template?: string;
  generated_slug?: string;
  class_list?: string[];
  parent?: number;
  title?: NativeText;
  content?: NativeText;
  author?: number;
  excerpt?: NativeText;
  featured_media?: number;
  comment_status?: "open" | "closed";
  ping_status?: "open" | "closed";
  menu_order?: number;
  meta?: NativeObject;
  template?: string;
}

export interface NativeMedia extends NativeLinks {
  date?: string | null;
  date_gmt?: string | null;
  guid?: NativeText;
  id?: number;
  link?: string;
  modified?: string;
  modified_gmt?: string;
  slug?: string;
  status?: string;
  type?: string;
  permalink_template?: string;
  generated_slug?: string;
  class_list?: string[];
  title?: NativeText;
  author?: number;
  featured_media?: number;
  comment_status?: "open" | "closed";
  ping_status?: "open" | "closed";
  meta?: NativeObject;
  template?: string;
  alt_text?: string;
  caption?: NativeText;
  description?: NativeText;
  media_type?: "image" | "file";
  mime_type?: string;
  media_details?: NativeMediaDetails;
  post?: number | null;
  edit_root?: number;
  source_url?: string;
  missing_image_sizes?: string[];
  filename?: string;
  filesize?: number | null;
  exif_orientation?: number;
  image_quality?: { default?: number; sizes?: Record<string, number> };
  image_output_format?: string | null;
  image_save_progressive?: boolean;
}

export interface NativeUser extends NativeLinks {
  id?: number;
  username?: string;
  name?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  url?: string;
  description?: string;
  link?: string;
  locale?: string;
  nickname?: string;
  slug?: string;
  registered_date?: string;
  roles?: string[];
  capabilities?: Record<string, boolean>;
  extra_capabilities?: Record<string, boolean>;
  meta?: NativeObject;
  avatar_urls?: Record<string, string>;
}

export interface NativeComment extends NativeLinks {
  id?: number;
  author?: number;
  author_email?: string;
  author_ip?: string;
  author_name?: string;
  author_url?: string;
  author_user_agent?: string;
  content?: NativeText;
  date?: string;
  date_gmt?: string;
  link?: string;
  parent?: number;
  post?: number;
  status?: string;
  type?: string;
  reaction_summary?: NativeObject;
  meta?: NativeObject;
  author_avatar_urls?: Record<string, string>;
}

export interface NativeTemplate extends NativeLinks {
  id?: string;
  slug?: string;
  theme?: string;
  type?: string;
  source?: string;
  origin?: string;
  content?: NativeText | string;
  title?: NativeText | string;
  description?: string;
  status?: string;
  wp_id?: number;
  has_theme_file?: boolean;
  author?: number;
  modified?: string | null;
  author_text?: string;
  original_source?: string;
  date?: string | null;
  is_custom?: boolean;
  plugin?: string;
}

export interface NativeTemplatePart extends Omit<NativeTemplate, "is_custom" | "plugin"> {
  area?: string;
}

export interface NativeMenuItem extends NativeLinks {
  title?: string | NativeText;
  id?: number;
  type_label?: string;
  type?: "custom" | "taxonomy" | "post_type" | "post_type_archive";
  status?: string;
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
  invalid?: boolean;
  menus?: number;
  meta?: NativeObject;
}

export interface NativeMenu extends NativeLinks {
  id?: number;
  description?: string;
  name?: string;
  slug?: string;
  meta?: NativeObject;
  locations?: string[];
  auto_add?: boolean;
}

export interface NativeMenuLocation extends NativeLinks {
  name?: string;
  description?: string;
  menu?: number;
}

export interface NativeBlock extends NativeLinks {
  date?: string | null;
  date_gmt?: string | null;
  guid?: NativeText;
  id?: number;
  link?: string;
  modified?: string;
  modified_gmt?: string;
  slug?: string;
  status?: string;
  type?: string;
  password?: string;
  title?: NativeText;
  content?: NativeText;
  author?: number;
  excerpt?: NativeText;
  meta?: NativeObject;
  template?: string;
  wp_pattern_category?: number[];
}

export interface NativeNavigation extends NativeLinks {
  date?: string | null;
  date_gmt?: string | null;
  guid?: NativeText;
  id?: number;
  link?: string;
  modified?: string;
  modified_gmt?: string;
  slug?: string;
  status?: string;
  type?: string;
  password?: string;
  title?: NativeText;
  content?: NativeText;
  template?: string;
}

export interface NativeTerm extends NativeLinks {
  id?: number;
  count?: number;
  description?: string;
  link?: string;
  name?: string;
  slug?: string;
  taxonomy?: string;
  meta?: NativeObject;
}

export interface NativeCategory extends NativeTerm {
  parent?: number;
}
