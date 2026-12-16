import type { RestRequester } from "../../client/index.js";
import {
  assertOptionalNonNegativeId,
  assertPositiveId,
  assertUniquePositiveIds,
  assertDateTime,
} from "../shared/validation.js";
import { compactObject, isJsonObject } from "../shared/objects.js";
import { checkedFields, endpoints, deletionResult } from "../rest/endpoints.js";
import { iterateCollection } from "../rest/iterate.js";

/** 单个图片尺寸的文件与显示信息。 */
export interface MediaSize extends Record<string, unknown> {
  /** 此尺寸的图片宽度，单位为像素。 */
  width?: number;
  /** 此尺寸的图片高度，单位为像素。 */
  height?: number;
  /** 该尺寸在媒体库中的文件名。 */
  file?: string;
  /** 对应文件的完整访问地址。 */
  source_url?: string;
  /** 实际输出文件的 MIME 类型。 */
  mime_type?: string;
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
  /** 附件编号。 */
  id: number;
  /** 文件原始地址。 */
  source_url?: string;
  /** 文件 MIME 类型。 */
  mime_type?: string;
  /** 图片替代文本。 */
  alt_text?: string;
  /** 关联文章编号。 */
  post?: number | null;
  /** 缩略图及尺寸等元信息。 */
  media_details?: MediaDetails;
  /** 媒体标题。 */
  title?: MediaText;
  /** 附件说明。 */
  caption?: MediaText;
  /** 详细描述。 */
  description?: MediaText;
  /** 编辑上下文下待生成的图片尺寸名称。 */
  missing_image_sizes?: string[];
  /** 编辑链起始附件的编号，零表示未关联原图。 */
  edit_root?: number;
  /** 编辑上下文可见的文件名。 */
  filename?: string;
  /** 编辑上下文可见的文件大小，单位为字节。 */
  filesize?: number | null;
}

/** 媒体上传与编辑共用字段，空字符串表示清空。 */
export interface MediaFields {
  /** 媒体标题。 */
  title?: string;
  /** 图片替代文本。 */
  alt_text?: string;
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
  generate_sub_sizes?: boolean;
  /** 是否允许站点在上传时转换图片格式。 */
  convert_format?: boolean;
}

/** 媒体库分页及筛选条件。 */
export interface MediaQuery {
  /** 起始页码。 */
  page?: number;
  /** 跳过的附件数，与 page 互斥。 */
  offset?: number;
  /** 每页数量。 */
  per_page?: number;
  /** 搜索关键字。 */
  search?: string;
  /** 所属文章编号。 */
  parent?: number;
  /** 媒体种类。 */
  media_type?: string | string[];
  /** MIME 类型。 */
  mime_type?: string | string[];
  /** 限定附件状态。 */
  status?: "inherit" | "private" | "trash";
  /** 请求编辑原文或展示内容。 */
  context?: "view" | "edit";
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
  orderby?: "date" | "modified" | "id" | "title" | "include";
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

/** 验证每个操作的必填参数，避免无效裁剪和空操作生成新附件。 */
function checkModifier(modifier: ImageModifier) {
  if (modifier?.type === "rotate") {
    if (Number.isFinite(modifier.args?.angle) && modifier.args.angle % 360 !== 0) return;
  } else if (modifier?.type === "flip") {
    const flip = modifier.args?.flip;
    if (
      typeof flip?.horizontal === "boolean" &&
      typeof flip.vertical === "boolean" &&
      (flip.horizontal || flip.vertical)
    )
      return;
  } else if (modifier?.type === "crop" && modifier.args) {
    const { left, top, width, height } = modifier.args;
    if (
      [left, top, width, height].every(Number.isFinite) &&
      left >= 0 &&
      top >= 0 &&
      width > 0 &&
      height > 0 &&
      left + width <= 100 &&
      top + height <= 100
    )
      return;
  }
  throw new TypeError("Invalid image modifier.");
}

/** 校验媒体写入字段，阻止额外字段覆盖文件。 */
function fields(input: MediaFields) {
  if (!isJsonObject(input)) throw new TypeError("Expected media fields.");
  const values = compactObject({ ...input });
  for (const [key, value] of Object.entries(values)) {
    if (key === "post") {
      if (typeof value !== "number") throw new TypeError("Invalid post.");
      assertOptionalNonNegativeId(value, "Post");
    } else if (!["title", "caption", "description", "alt_text"].includes(key) || typeof value !== "string")
      throw new TypeError("Invalid media field: " + key);
  }
  return values;
}

/** 验证响应附件编号，保留原始媒体字段。 */
function item(data: MediaItem, id?: number) {
  assertPositiveId(data?.id, "Media id");
  if (id !== undefined && data.id !== id) throw new Error("Unexpected media id.");
  return data;
}

/** 使用独立的媒体端点，所有上传和变更共用站点客户端的认证与超时机制。 */
export function createMediaApi(client: RestRequester) {
  const path = "wp/v2/media";
  const api = endpoints(client);

  /** 分页获取媒体列表，保留分页响应头。 */
  async function get_media_items(args: MediaQuery = {}) {
    assertOptionalNonNegativeId(args.parent, "Parent");
    assertOptionalNonNegativeId(args.offset, "Offset");
    if (args.offset !== undefined && args.page !== undefined) throw new TypeError("Choose page or offset.");
    const query = checkedFields(args, [
      "page",
      "offset",
      "per_page",
      "search",
      "parent",
      "media_type",
      "mime_type",
      "status",
      "context",
      "include",
      "exclude",
      "after",
      "before",
      "order",
      "orderby",
    ]);
    assertDateTime(args.after, "after");
    assertDateTime(args.before, "before");
    assertUniquePositiveIds(args.include, "include");
    assertUniquePositiveIds(args.exclude, "exclude");
    if (args.include?.length === 0 || args.exclude?.length === 0 || (args.orderby === "include" && !args.include))
      throw new TypeError("Invalid media IDs.");
    for (const filter of [args.media_type, args.mime_type]) {
      if (filter === undefined) continue;
      const values = Array.isArray(filter) ? filter : [filter];
      if (!values.length || values.some((value) => typeof value !== "string" || !value.trim()))
        throw new TypeError("Invalid media type.");
    }
    if (args.status !== undefined && !["inherit", "private", "trash"].includes(args.status))
      throw new TypeError("Invalid status.");
    if (args.order !== undefined && !["asc", "desc"].includes(args.order)) throw new TypeError("Invalid order.");
    if (args.orderby !== undefined && !["date", "modified", "id", "title", "include"].includes(args.orderby))
      throw new TypeError("Invalid orderby.");
    // WordPress 会忽略不在站点许可列表中的 MIME，全部失效时甚至会返回未筛选集合。
    const kinds = new Set([args.media_type ?? []].flat());
    const types = new Set([args.mime_type ?? []].flat());
    const result = await api.page<MediaItem>("media", { ...query });
    for (const row of result.items) {
      item(row);
      if (!kinds.size && !types.size) continue;
      const mime = row.mime_type;
      if (typeof mime !== "string" || (!types.has(mime) && !kinds.has(mime.split("/")[0]))) {
        throw new Error("WordPress returned media outside the requested MIME filters.");
      }
    }
    return result;
  }

  return {
    get_media_items,
    /** 按页惰性遍历媒体，提前结束时不再请求下一页。 */
    iterate_media(args: MediaQuery = {}) {
      const filters = structuredClone(args);
      if (filters.offset !== undefined && filters.page !== undefined) throw new TypeError("Choose page or offset.");
      if (filters.offset !== undefined) filters.per_page ??= 10;
      return iterateCollection(
        (page, offset) => get_media_items({ ...filters, page, offset }),
        filters.page,
        filters.offset,
        filters.per_page,
      );
    },
    /** 读取单个附件。 */
    async get_media(id: number, context?: "view" | "edit") {
      if (context !== undefined && context !== "edit" && context !== "view") throw new TypeError("Invalid context.");
      assertPositiveId(id, "Media id");
      return item(
        (await client.request<MediaItem>({ method: "GET", path: path + "/" + id, query: { context } })).data,
        id,
      );
    },
    /** 从原附件生成新的编辑版本，返回新附件而非覆盖原编号。 */
    async edit_media(id: number, src: string, modifiers: ImageModifier[], input: MediaFields = {}) {
      assertPositiveId(id, "Media id");
      if (typeof src !== "string" || !URL.canParse(src) || !["http:", "https:"].includes(new URL(src).protocol))
        throw new TypeError("Expected an attachment source URL.");
      if (!Array.isArray(modifiers) || !modifiers.length) throw new TypeError("Missing image modifiers.");
      for (const modifier of modifiers) checkModifier(modifier);
      const edited = item(
        await api.object<MediaItem>("media/" + id + "/edit", undefined, { src, modifiers, ...fields(input) }),
      );
      if (edited.id === id) throw new Error("Image edit did not return a new attachment.");
      return edited;
    },
    /** 为已有附件补生成缺失的图片尺寸。 */
    async create_media_subsizes(id: number) {
      assertPositiveId(id, "Media id");
      return item(
        await api.object<MediaItem>("media/" + id + "/post-process", undefined, {
          /** 核心控制器支持的后处理动作。 */
          action: "create-image-subsizes",
        }),
        id,
      );
    },
    /** 单次表单上传文件与说明，由 Fetch 自动生成 multipart 边界。 */
    async upload_media(file: Blob, filename: string, input: MediaUploadFields = {}) {
      if (!(file instanceof Blob) || !file.size) throw new TypeError("Expected a non-empty Blob.");
      if (
        typeof filename !== "string" ||
        !filename.trim() ||
        /[\\/\x00-\x1f]/.test(filename) ||
        /^\.{1,2}$/.test(filename)
      )
        throw new TypeError("Invalid filename.");
      if (!isJsonObject(input)) throw new TypeError("Expected media fields.");
      const { generate_sub_sizes, convert_format, ...metadata } = input;
      const body = new FormData();
      for (const [key, value] of Object.entries({ generate_sub_sizes, convert_format })) {
        if (value === undefined) continue;
        if (typeof value !== "boolean") throw new TypeError("Invalid upload option: " + key);
        body.set(key, String(value));
      }
      body.set("file", file, filename);
      for (const [key, value] of Object.entries(fields(metadata))) body.set(key, String(value));
      return item((await client.request<MediaItem>({ method: "POST", path, body, bodyFormat: "raw" })).data);
    },
    /** 仅修改调用方提供的附件信息。 */
    async update_media(id: number, input: MediaFields) {
      assertPositiveId(id, "Media id");
      const body = fields(input);
      if (!Object.keys(body).length) throw new TypeError("Missing media fields.");
      return item((await client.request<MediaItem>({ method: "POST", path: path + "/" + id, body })).data, id);
    },
    /** 默认请求移入回收站，仅显式传入 true 时永久删除，不自动升级删除方式。 */
    async delete_media(id: number, force = false) {
      assertPositiveId(id, "Media id");
      if (typeof force !== "boolean") throw new TypeError("Invalid force.");
      const { data } = await client.request({ method: "DELETE", path: path + "/" + id, query: { force } });
      return deletionResult<MediaItem>(data, id, force);
    },
  };
}
