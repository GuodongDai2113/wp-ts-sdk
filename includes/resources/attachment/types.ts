import type { CollectionArgs } from "../../shared/query.js";
import type { Post } from "../../models/post.js";

/** 单个图片尺寸的文件与显示信息。 */
export interface MediaSize extends Record<string, unknown> {
  /** 此尺寸的图片宽度，单位为像素。 */
  width?: number;
  /** 此尺寸的图片高度，单位为像素。 */
  height?: number;
  /** 该尺寸在媒体库中的文件名。 */
  file?: string;
  /** 对应文件的完整访问地址。 */
  sourceUrl?: string;
  /** 实际输出文件的 MIME 类型。 */
  mimeType?: string;
}

/** 图片元数据，保留其他附件类型或插件提供的字段。 */
export interface MediaDetails extends Record<string, unknown> {
  /** 当前附件的宽度，单位为像素。 */
  width?: number;
  /** 当前附件的高度，单位为像素。 */
  height?: number;
  /** 按站点注册的尺寸名称索引可用图片。 */
  sizes?: Record<string, MediaSize>;
}

/** 区分编辑上下文的原文与已渲染内容。 */
export interface MediaText {
  /** 编辑上下文可读取的原文。 */
  raw?: string;
  /** 服务端渲染的内容。 */
  rendered?: string;
}

/** 媒体响应保留站点追加字段和不同上下文中的原文、渲染值。 */
export interface MediaItem extends Record<string, unknown> {
  /** 附件的固定链接别名。 */
  slug?: string;
  /** 已通过 REST 公开的附件元数据。 */
  meta?: Record<string, unknown>;
  /** 附件编号。 */
  id: number;
  /** 附件控制器返回的文章类型。 */
  type?: "attachment";
  /** 文件原始地址。 */
  sourceUrl?: string;
  /** 文件 MIME 类型。 */
  mimeType?: string;
  /** 图片替代文本。 */
  altText?: string;
  /** 关联文章编号。 */
  post?: number | null;
  /** 缩略图及尺寸等元信息。 */
  mediaDetails?: MediaDetails;
  /** 媒体标题。 */
  title?: MediaText;
  /** 附件说明。 */
  caption?: MediaText;
  /** 详细描述。 */
  description?: MediaText;
  /** 编辑上下文下待生成的图片尺寸名称。 */
  missingImageSizes?: string[];
  /** 编辑链起始附件的编号，零表示未关联原图。 */
  editRoot?: number;
  /** 编辑上下文可见的文件名。 */
  filename?: string;
  /** 编辑上下文可见的文件大小，单位为字节。 */
  filesize?: number | null;
}

/** 媒体上传与编辑共用字段，空字符串表示清空。 */
export interface MediaFields {
  /** 附件的固定链接别名。 */
  slug?: string;
  /** 已通过 REST 公开的附件元数据。 */
  meta?: Record<string, unknown>;
  /** 媒体标题。 */
  title?: string;
  /** 图片替代文本。 */
  altText?: string;
  /** 媒体说明。 */
  caption?: string;
  /** 详细描述。 */
  description?: string;
  /** 关联文章编号，零表示解除关联。 */
  post?: number;
}

/** 上传专用选项，未指定的处理策略使用站点默认值。 */
export interface MediaUploadFields extends MediaFields {
  /** 是否在上传时生成子尺寸，关闭时也会影响自动旋转与大图缩放。 */
  generateSubSizes?: boolean;
  /** 是否允许站点在上传时转换图片格式。 */
  convertFormat?: boolean;
}

/** 媒体库分页及筛选条件。 */
export interface MediaQuery extends CollectionArgs {
  /** 跳过的附件数，与页码互斥。 */
  offset?: number;
  /** 所属文章编号。 */
  parent?: number;
  /** 媒体种类。 */
  mediaType?: string | string[];
  /** MIME 类型。 */
  mimeType?: string | string[];
  /** 限定附件状态。 */
  status?: "inherit" | "private" | "trash";

  /** 指定附件编号。 */
  include?: number[];
  /** 排除附件编号。 */
  exclude?: number[];
  /** 上传时间下限。 */
  after?: string;
  /** 上传时间上限。 */
  before?: string;
  /** 排序方向。 */
  order?: "asc" | "desc";
  /** 排序依据。 */
  orderBy?: "date" | "modified" | "id" | "title" | "include";
}

/** 以百分比指定裁剪矩形。 */
export interface CropArea {
  /** 左侧起点。 */
  left: number;
  /** 顶部起点。 */
  top: number;
  /** 裁剪宽度。 */
  width: number;
  /** 裁剪高度。 */
  height: number;
}

/** 按提交顺序依次执行的图片变换。 */
export type ImageModifier =
  | { /** 顺时针旋转。 */ type: "rotate"; /** 旋转参数。 */ args: { /** 角度。 */ angle: number } }
  | { /** 裁剪图片。 */ type: "crop"; /** 裁剪区域。 */ args: CropArea }
  | {
      /** 镜像翻转。 */ type: "flip";
      /** 翻转参数。 */ args: {
        /** 同时指定两个方向。 */
        flip: { /** 水平翻转。 */ horizontal: boolean; /** 垂直翻转。 */ vertical: boolean };
      };
    };

/** 附件使用文章模型，文件信息保留在同一份 REST 响应中。 */
export type AttachmentPost = Post & {
  /** 附件文章的固定类型。 */
  type: "attachment";
  /** 附件控制器返回的文件及图片尺寸信息。 */
  readonly restFields: Readonly<MediaItem>;
};
