import { checkedFields, iterateCollection, preparePagination } from "../../controllers/internal.js";

import { isPlainObject } from "../../shared/objects.js";
import { definitions } from "../definitions.js";

import type { Post } from "../../models/post.js";
import { postFromRest } from "../mappers/post.js";
import type { WordPressContext } from "../../context.js";
import {
  assertOptionalNonNegativeId,
  assertPositiveId,
  assertUniquePositiveIds,
  assertDateTime,
} from "../../shared/validation.js";
import { fields, uploadBody } from "./upload.js";
import type {
  AttachmentPost,
  MediaItem,
  MediaQuery,
  MediaDetails,
  MediaFields,
  MediaUploadFields,
  ImageModifier,
} from "./types.js";
import { checkModifier } from "./image.js";
/** 校验附件类型并映射文章标题、正文、摘要、父级及 MIME 类型。 */
function attachmentPost(data: MediaItem, id?: number): AttachmentPost {
  return postFromRest(item(data, id), "attachment") as AttachmentPost;
}

/** 验证响应附件编号，保留原始媒体字段。 */
function item(data: MediaItem, id?: number) {
  assertPositiveId(data?.id, "Media id");
  if (id !== undefined && data.id !== id) throw new Error("Unexpected media id.");
  return data;
}

/** 使用独立的媒体端点，所有上传和变更共用站点客户端的认证与超时机制。 */
export function createAttachmentApi({ rest }: WordPressContext) {
  const api = rest.controller(definitions.media);

  /** 分页获取媒体列表，保留分页响应头。 */
  async function getAttachments(args: MediaQuery = {}) {
    assertOptionalNonNegativeId(args.parent, "Parent");

    const query = checkedFields(args, [
      "page",
      "offset",
      "perPage",
      "search",
      "parent",
      "mediaType",
      "mimeType",
      "status",
      "context",
      "include",
      "exclude",
      "after",
      "before",
      "order",
      "orderBy",
    ]);
    assertDateTime(args.after, "after");
    assertDateTime(args.before, "before");
    assertUniquePositiveIds(args.include, "include");
    assertUniquePositiveIds(args.exclude, "exclude");
    if (args.include?.length === 0 || args.exclude?.length === 0 || (args.orderBy === "include" && !args.include))
      throw new TypeError("Invalid media IDs.");
    for (const filter of [args.mediaType, args.mimeType]) {
      if (filter === undefined) continue;
      const values = Array.isArray(filter) ? filter : [filter];
      if (!values.length || values.some((value) => typeof value !== "string" || !value.trim()))
        throw new TypeError("Invalid media type.");
    }
    if (args.status !== undefined && !["inherit", "private", "trash"].includes(args.status))
      throw new TypeError("Invalid status.");
    if (args.order !== undefined && !["asc", "desc"].includes(args.order)) throw new TypeError("Invalid order.");
    if (args.orderBy !== undefined && !["date", "modified", "id", "title", "include"].includes(args.orderBy))
      throw new TypeError("Invalid orderBy.");
    // WordPress 会忽略不在站点许可列表中的 MIME，全部失效时甚至会返回未筛选集合。
    const kinds = new Set([args.mediaType ?? []].flat());
    const types = new Set([args.mimeType ?? []].flat());
    const result = await api.page<MediaItem>({ ...query });
    for (const row of result.items) {
      if (!kinds.size && !types.size) continue;
      const mime = row.mimeType;
      if (typeof mime !== "string" || (!types.has(mime) && !kinds.has(mime.split("/")[0]))) {
        throw new Error("WordPress returned media outside the requested MIME filters.");
      }
    }
    return { items: result.items.map((row) => attachmentPost(row)), pagination: result.pagination };
  }

  /** 从附件控制器读取文章记录，不请求物理文件。 */
  async function getAttachment(id: number, context?: "view" | "edit") {
    if (context !== undefined && context !== "edit" && context !== "view") throw new TypeError("Invalid context.");
    assertPositiveId(id, "Media id");
    const data = await api.get<MediaItem>(String(id), { context });
    return attachmentPost(data, id);
  }

  /** 按请求窗口惰性遍历附件文章。 */
  function iterateAttachments(args: MediaQuery = {}) {
    if (!isPlainObject(args)) throw new TypeError("Expected plain query fields.");
    const filters = structuredClone(args);
    const window = preparePagination(filters);
    return iterateCollection(
      (page, offset) => getAttachments({ ...filters, page, offset, perPage: window.perPage }),
      window.page,
      window.offset,
      window.size,
    );
  }

  /** 支持直接使用已读取的附件，避免读取文件信息时重复请求。 */
  async function attachmentFields(source: number | Post): Promise<Readonly<MediaItem>> {
    const post = typeof source === "number" ? await getAttachment(source) : source;
    if (post.type !== "attachment" || !post.restFields || post.restFields.id !== post.id)
      throw new TypeError("Expected an attachment post.");
    return post.restFields as Readonly<MediaItem>;
  }

  return {
    getAttachment,
    getAttachments,
    iterateAttachments,
    /** 获取附件关联文件的访问地址，未提供时返回假值。 */
    async getAttachmentUrl(source: number | Post): Promise<string | false> {
      return (await attachmentFields(source)).sourceUrl || false;
    },
    /** 获取附件控制器公开的尺寸及文件元数据。 */
    async getAttachmentMetadata(source: number | Post): Promise<MediaDetails | false> {
      return (await attachmentFields(source)).mediaDetails ?? false;
    },
    /** 保留附件列表的分页统计，每项仅返回 restFields。 */
    async getMediaItems(args: MediaQuery = {}) {
      const { items, pagination } = await getAttachments(args);
      return { items: items.map((post) => post.restFields), pagination };
    },
    /** 沿用附件的分页规则，逐项返回媒体 REST 字段。 */
    iterateMedia(args: MediaQuery = {}) {
      const posts = iterateAttachments(args);
      /** 复用创建迭代器时固定的查询条件，按需提取原始字段。 */
      async function* rows() {
        for await (const post of posts) yield post.restFields;
      }
      return rows();
    },
    /** 仅返回指定上下文中可见的附件 REST 字段。 */
    async getMedia(id: number, context?: "view" | "edit") {
      return (await getAttachment(id, context)).restFields;
    },
    /** 从原附件生成新的编辑版本，返回新附件而非覆盖原编号。 */
    async editMedia(id: number, src: string, modifiers: ImageModifier[], input: MediaFields = {}) {
      assertPositiveId(id, "Media id");
      if (typeof src !== "string" || !URL.canParse(src) || !["http:", "https:"].includes(new URL(src).protocol))
        throw new TypeError("Expected an attachment source URL.");
      if (!Array.isArray(modifiers) || !modifiers.length) throw new TypeError("Missing image modifiers.");
      for (const modifier of modifiers) checkModifier(modifier);
      const edited = item(await api.post<MediaItem>({ src, modifiers, ...fields(input) }, id + "/edit"));
      if (edited.id === id) throw new Error("Image edit did not return a new attachment.");
      return edited;
    },
    /** 为已有附件补生成缺失的图片尺寸。 */
    async createMediaSubsizes(id: number) {
      assertPositiveId(id, "Media id");
      return item(
        await api.post<MediaItem>(
          {
            /** 核心控制器支持的后处理动作。 */
            action: "create-image-subsizes",
          },
          id + "/post-process",
        ),
        id,
      );
    },
    /** 单次表单上传文件与说明，由 Fetch 自动生成 multipart 边界。 */
    async uploadMedia(file: Blob, filename: string, input: MediaUploadFields = {}) {
      const body = uploadBody(file, filename, input);
      return item(await api.post<MediaItem>(body));
    },
    /** 仅修改调用方提供的附件信息。 */
    async updateMedia(id: number, input: MediaFields) {
      assertPositiveId(id, "Media id");
      const body = fields(input);
      if (!Object.keys(body).length) throw new TypeError("Missing media fields.");
      return item(await api.post<MediaItem>(body, String(id)), id);
    },
    /** 默认请求移入回收站，仅显式传入 true 时永久删除，不自动升级删除方式。 */
    async deleteMedia(id: number, force = false) {
      return api.delete<MediaItem>(id, force);
    },
  };
}
