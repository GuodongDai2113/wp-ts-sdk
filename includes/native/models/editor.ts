import type {
  NativeObject,
  NativeLinks,
  NativeText,
  NativeWidgetInstance,
  NativeFamilySettings,
  NativeFaceSettings,
} from "./common.js";
import type { NativeTemplate } from "./content.js";
export interface NativeGlobalStyles extends NativeLinks {
  id?: number;
  styles?: NativeObject;
  settings?: NativeObject;
  title?: NativeText | string;
}

export interface NativeStyleRevision extends NativeLinks {
  author?: number;
  date?: string;
  date_gmt?: string;
  id?: number;
  modified?: string;
  modified_gmt?: string;
  parent?: number;
  styles?: NativeObject;
  settings?: NativeObject;
}

export interface NativeRevision extends NativeLinks {
  author?: number;
  date?: string;
  date_gmt?: string;
  guid?: NativeText;
  id?: number;
  modified?: string;
  modified_gmt?: string;
  parent?: number;
  slug?: string;
  title?: NativeText;
  content?: NativeText;
  excerpt?: NativeText;
  meta?: NativeObject;
  preview_link?: string;
}

export interface NativeTemplateRevision extends Omit<NativeTemplate, "id"> {
  id?: number | string;
  parent?: number;
}

export interface NativeSidebar extends NativeLinks {
  id?: string;
  name?: string;
  description?: string;
  class?: string;
  before_widget?: string;
  after_widget?: string;
  before_title?: string;
  after_title?: string;
  status?: string;
  widgets?: (string | NativeWidget)[];
}

export interface NativeWidget extends NativeLinks {
  id?: string;
  id_base?: string;
  sidebar?: string;
  rendered?: string;
  rendered_form?: string;
  instance?: NativeWidgetInstance;
  form_data?: string;
}

export interface NativeWidgetType extends NativeLinks {
  id?: string;
  name?: string;
  description?: string;
  is_multi?: boolean;
  classname?: string;
}

export interface NativeFontCollection extends NativeLinks {
  slug?: string;
  name?: string;
  description?: string;
  font_families?: NativeFamilySettings[];
  categories?: unknown[];
}

export interface NativeFontFamily extends NativeLinks {
  id?: number;
  theme_json_version?: number;
  font_faces?: number[];
  font_family_settings?: NativeFamilySettings;
}

export interface NativeFontFace extends NativeLinks {
  id?: number;
  theme_json_version?: number;
  parent?: number;
  font_face_settings?: NativeFaceSettings;
}

export interface NativeIcon extends NativeLinks {
  name?: string;
  label?: string;
  content?: string;
  collection?: string;
  keywords?: string[];
}

export interface NativeIconCollection extends NativeLinks {
  slug?: string;
  label?: string;
  description?: string;
}

export interface NativeViewConfig extends NativeLinks {
  kind?: string;
  name?: string;
  version?: number;
  default_view?: NativeObject;
  default_layouts?: NativeObject;
  view_list?: NativeObject[];
  form?: NativeObject;
}

export interface NativeEntityFields extends NativeLinks {
  kind?: string;
  name?: string;
  fields?: NativeObject[];
  script_modules?: NativeObject[];
}

export interface NativeEntityActions extends NativeLinks {
  kind?: string;
  name?: string;
  actions?: NativeObject[];
  script_modules?: NativeObject[];
}

export interface NativeBlockType extends NativeLinks {
  api_version?: number;
  title?: string;
  name?: string;
  description?: string;
  icon?: string | NativeObject | null;
  attributes?: Record<string, NativeObject> | null;
  provides_context?: NativeObject;
  uses_context?: string[];
  selectors?: NativeObject;
  supports?: NativeObject;
  category?: string | null;
  is_dynamic?: boolean;
  editor_script_handles?: string[];
  script_handles?: string[];
  view_script_handles?: string[];
  view_script_module_ids?: string[];
  editor_style_handles?: string[];
  style_handles?: string[];
  view_style_handles?: string[];
  styles?: NativeObject[];
  variations?: NativeObject[];
  textdomain?: string | null;
  parent?: string[] | null;
  ancestor?: string[] | null;
  allowed_blocks?: string[] | null;
  keywords?: string[];
  example?: NativeObject | null;
  block_hooks?: NativeObject;
  editor_script?: string | null;
  script?: string | null;
  view_script?: string | null;
  editor_style?: string | null;
  style?: string | null;
}

export interface NativePattern extends NativeLinks {
  name?: string;
  title?: string;
  content?: string;
  description?: string;
  viewport_width?: number;
  inserter?: boolean;
  categories?: string[];
  keywords?: string[];
  block_types?: string[];
  post_types?: string[];
  template_types?: string[];
  source?: string;
}

export interface NativePatternCategory extends NativeLinks {
  name?: string;
  label?: string;
  description?: string;
}

export interface NativeDirectoryBlock extends NativeLinks {
  name?: string;
  title?: string;
  description?: string;
  id?: string;
  rating?: number;
  rating_count?: number;
  active_installs?: number;
  author_block_rating?: number;
  author_block_count?: number;
  author?: string;
  icon?: string;
  last_updated?: string;
  humanized_updated?: string;
}

export interface NativeDirectoryPattern extends NativeLinks {
  id?: number;
  title?: string;
  content?: string;
  categories?: string[];
  keywords?: string[];
  description?: string;
  viewport_width?: number;
  block_types?: string[];
}

export interface NativeAbility extends NativeLinks {
  name?: string;
  label?: string;
  description?: string;
  category?: string;
  required_capabilities?: string[];
  input_schema?: NativeObject;
  output_schema?: NativeObject;
  meta?: {
    annotations?: { readonly?: boolean | null; destructive?: boolean | null; idempotent?: boolean | null };
    public?: boolean;
  } & NativeObject;
}

export interface NativeAbilityCategory extends NativeLinks {
  slug?: string;
  label?: string;
  description?: string;
  meta?: NativeObject;
}
