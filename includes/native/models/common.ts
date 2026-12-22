/** 原生响应保留 WordPress 字段名。权限、上下文和 _fields 都可能省略字段。 */
export type NativeObject = Record<string, unknown>;
/** 关联资源链接按关系名分组，嵌入项可为资源或资源列表。 */
export interface NativeLinks {
  _links?: Record<string, Array<{ href: string; embeddable?: boolean } & NativeObject>>;
  _embedded?: Record<string, unknown[]>;
}
/** 原始正文通常需要 edit 权限，公开请求只保证可见的渲染字段。 */
export interface NativeText {
  raw?: string;
  rendered?: string;
  protected?: boolean;
  block_version?: number;
}
export type NativeTextInput = string | { raw: string };
export type NativePostStatus = "publish" | "draft" | "pending" | "private" | "future";
export interface NativeMediaDetails extends NativeObject {
  width?: number;
  height?: number;
  file?: string;
  filesize?: number;
  sizes?: Record<
    string,
    { file?: string; width?: number; height?: number; mime_type?: string; source_url?: string; filesize?: number }
  >;
  image_meta?: NativeObject;
}
export interface NativeWidgetInstance {
  raw?: NativeObject;
  encoded?: string;
  hash?: string;
}
export interface NativeFamilySettings {
  name: string;
  slug: string;
  fontFamily: string;
  preview?: string;
}
export interface NativeFaceSettings {
  fontFamily: string;
  src: string | string[];
  fontStyle?: string;
  fontWeight?: string | number;
  fontDisplay?: string;
  fontStretch?: string;
  ascentOverride?: string;
  descentOverride?: string;
  fontVariant?: string;
  fontFeatureSettings?: string;
  fontVariationSettings?: string;
  lineGapOverride?: string;
  sizeAdjust?: string;
  unicodeRange?: string;
  preview?: string;
}
