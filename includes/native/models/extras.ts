import type { NativeLinks, NativeWidgetInstance } from "./common.js";
import type { NativeMediaFields } from "./writes.js";

import type { ImageModifier } from "../../resources/attachment/types.js";

export interface NativeHealthResult extends NativeLinks {
  label?: string;
  status?: "good" | "recommended" | "critical";
  badge?: { label?: string; color?: string };
  description?: string;
  actions?: string;
  test?: string;
}
export interface NativeEmbed extends NativeLinks {
  version?: string;
  type?: string;
  title?: string;
  html?: string;
  author_name?: string;
  author_url?: string;
  provider_name?: string;
  provider_url?: string;
  thumbnail_url?: string;
  width?: number;
  height?: number;
}
export interface NativeUrlDetails extends NativeLinks {
  title?: string;
  icon?: string;
  image?: string;
  description?: string;
}

/** 图片编辑需要原始地址，可同时传入多个编辑操作。 */
export type NativeImageEdit = {
  src: string;
  modifiers?: ImageModifier[];
  rotation?: number;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
} & Pick<NativeMediaFields, "title" | "alt_text" | "description" | "caption" | "post">;
export type NativeDirectorySizes = Record<
  string,
  { size?: string | number; debug?: string | number; /** 原始字节数。 */ raw?: number }
>;
export type NativeWidgetPreview = { preview: string };
export type NativeWidgetEncoding = NativeWidgetPreview & { form: string; instance: NativeWidgetInstance };
