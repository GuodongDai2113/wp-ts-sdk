import type { NativeObject, NativeLinks, NativeText } from "./common.js";
export interface NativeSettings extends NativeLinks {
  title?: string;
  description?: string;
  url?: string;
  email?: string;
  timezone?: string;
  date_format?: string;
  time_format?: string;
  start_of_week?: number;
  language?: string;
  use_smilies?: boolean;
  default_category?: number;
  default_post_format?: string;
  posts_per_page?: number;
  show_on_front?: "posts" | "page";
  page_on_front?: number;
  page_for_posts?: number;
  page_for_privacy_policy?: number;
  default_ping_status?: "open" | "closed";
  default_comment_status?: "open" | "closed";
  site_logo?: number;
  site_icon?: number;
}

export interface NativePlugin extends NativeLinks {
  plugin?: string;
  status?: "active" | "inactive" | "network-active";
  name?: string;
  plugin_uri?: string;
  author?: string;
  author_uri?: string;
  description?: NativeText;
  version?: string;
  network_only?: boolean;
  requires_wp?: string;
  requires_php?: string;
  textdomain?: string;
}

export interface NativeTheme extends NativeLinks {
  stylesheet?: string;
  stylesheet_uri?: string;
  template?: string;
  template_uri?: string;
  author?: NativeText;
  author_uri?: NativeText;
  description?: NativeText;
  is_block_theme?: boolean;
  name?: NativeText;
  requires_php?: string;
  requires_wp?: string;
  screenshot?: string;
  tags?: { raw?: string[]; rendered?: string };
  textdomain?: string;
  theme_supports?: NativeObject;
  theme_uri?: NativeText;
  version?: string;
  status?: "active" | "inactive";
  default_template_types?: NativeObject[];
  default_template_part_areas?: NativeObject[];
}

export interface NativeStatus extends NativeLinks {
  name?: string;
  private?: boolean;
  protected?: boolean;
  public?: boolean;
  queryable?: boolean;
  show_in_list?: boolean;
  slug?: string;
  date_floating?: boolean;
}

export interface NativePostType extends NativeLinks {
  capabilities?: Record<string, string>;
  description?: string;
  hierarchical?: boolean;
  viewable?: boolean;
  labels?: Record<string, string>;
  name?: string;
  slug?: string;
  supports?: NativeObject;
  has_archive?: string | boolean;
  taxonomies?: string[];
  rest_base?: string;
  rest_namespace?: string;
  visibility?: NativeObject;
  icon?: string | null;
  template?: unknown[];
  template_lock?: string | boolean;
}

export interface NativeTaxonomy extends NativeLinks {
  capabilities?: Record<string, string>;
  description?: string;
  hierarchical?: boolean;
  labels?: Record<string, string>;
  name?: string;
  slug?: string;
  show_cloud?: boolean;
  types?: string[];
  rest_base?: string;
  rest_namespace?: string;
  visibility?: NativeObject;
}

export interface NativeSearchHit extends NativeLinks {
  id?: number | string;
  title?: string;
  url?: string;
  type?: string;
  subtype?: string;
}
