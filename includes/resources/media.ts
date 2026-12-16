import type { RestRequester } from "../../core/index.js";
import {
  assertOptionalNonNegativeId,
  assertPositiveId,
  assertUniquePositiveIds,
  assertDateTime,
} from "../shared/validation.js";
import { compactObject, isJsonObject } from "../shared/objects.js";
import { checkedFields, endpoints } from "../rest/endpoints.js";
import { iterateCollection } from "../rest/iterate.js";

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
  media_details?: Record<string, unknown>;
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

/** 媒体库分页及筛选条件。 */
export interface MediaQuery {
  /** 起始页码。 */
  page?: number;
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
    const query = checkedFields(args, [
      "page",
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
    const result = await api.page<MediaItem>("media", { ...query });
    for (const row of result.items) item(row);
    return result;
  }

  return {
    get_media_items,
    /** 按页惰性遍历媒体，提前结束时不再请求下一页。 */
    iterate_media(args: MediaQuery = {}) {
      const filters = structuredClone(args);
      return iterateCollection((page) => get_media_items({ ...filters, page }), filters.page);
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
      return item(
        await api.object<MediaItem>("media/" + id + "/edit", undefined, { src, modifiers, ...fields(input) }),
      );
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
    async upload_media(file: Blob, filename: string, input: MediaFields = {}) {
      if (!(file instanceof Blob) || !file.size) throw new TypeError("Expected a non-empty Blob.");
      if (
        typeof filename !== "string" ||
        !filename.trim() ||
        /[\\/\x00-\x1f]/.test(filename) ||
        /^\.{1,2}$/.test(filename)
      )
        throw new TypeError("Invalid filename.");
      const body = new FormData();
      body.set("file", file, filename);
      for (const [key, value] of Object.entries(fields(input))) body.set(key, String(value));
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
      return (
        await client.request<Record<string, unknown>>({
          method: "DELETE",
          path: path + "/" + id,
          query: { force },
        })
      ).data;
    },
  };
}
