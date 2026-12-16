import { postTarget } from "../../controllers/internal.js";

import type { WordPressContext } from "../../context.js";
import { isPlainObject } from "../../shared/objects.js";
import { postQueryInput } from "./query.js";
import { postFromRest } from "../mappers/post.js";
import { normalizePostWrite, type PostWriteFields } from "./fields.js";
import { PostQuery, type PostQueryArgs } from "../../models/post-query.js";
import type { Post } from "../../models/post.js";
import { postTaxonomies } from "../routes.js";
import type { ListResult, ReadContext } from "../../controllers/index.js";
import type { AttachmentPost, MediaQuery } from "../attachment/types.js";
import { attachmentQuery } from "../attachment/query.js";
/** 文章接口仅读取附件，不依赖媒体上传、编辑和删除能力。 */
interface AttachmentReader {
  /** 读取指定编号的附件。 */
  getAttachment(id: number, context?: ReadContext): Promise<AttachmentPost>;
  /** 分页读取符合条件的附件。 */
  getAttachments(query: MediaQuery): Promise<ListResult<AttachmentPost>>;
  /** 按需读取后续附件。 */
  iterateAttachments(query: MediaQuery): AsyncIterable<AttachmentPost>;
}
/** 绑定文章操作，附件读取由媒体控制器处理。 */
export function createPostApi({ rest, registry }: WordPressContext, attachments: AttachmentReader) {
  /** 请求发出前固定分类字段，后续页和响应沿用该映射。 */
  function mapper(type: string) {
    const { taxonomies } = postTaxonomies(registry, type);
    /** 使用同一份分类映射解析当前请求中的每一条记录。 */
    return function mapPost(row: Record<string, unknown>) {
      return postFromRest(row, type, taxonomies);
    };
  }
  /** 读取附件文章时保留可直接用于文件查询的附件响应类型。 */
  function getPost(id: number, postType: "attachment", context?: "view" | "edit"): Promise<AttachmentPost>;
  /** 按文章类型读取指定记录，缺省读取普通文章。 */
  function getPost(id: number, postType?: string, context?: "view" | "edit"): Promise<Post>;
  /** 依据文章类型选择控制器，附件和普通文章均返回文章模型。 */
  async function getPost(id: number, postType = "post", context?: "view" | "edit") {
    if (postType === "attachment") return attachments.getAttachment(id, context);
    const target = postTarget(postType);
    const map = mapper(postType);
    return map(await rest.get({ target, id, context }));
  }

  /** 将同一套文章查询条件分派给附件或通用文章控制器。 */
  async function readPosts(args: PostQueryArgs) {
    const query = new PostQuery(args);
    if (query.params.type === "attachment") {
      const { items: posts, pagination } = await attachments.getAttachments(attachmentQuery(query.params));
      return { query, posts, pagination };
    }
    const request = postQueryInput(query);
    const map = mapper(query.params.type);
    const { items, pagination } = await rest.list(request);
    const posts = items.map(map);
    return { query, posts, pagination };
  }

  /** 执行文章查询并在独立模型上记录本次分页结果。 */
  async function queryPosts(args: PostQueryArgs = {}) {
    const { query, posts, pagination } = await readPosts(args);
    return Object.assign(query, {
      /** 当前页文章对象。 */
      posts,
      /** 当前页实际返回数量。 */
      postCount: posts.length,
      /** 所有匹配的文章总数。 */
      foundPosts: pagination.total,
      /** 当前分页大小对应的总页数。 */
      maxNumPages: pagination.totalPages,
      /** 本次 REST 响应的分页信息。 */
      pagination,
    });
  }
  /** 按编号更新文章，资源身份与写入内容分离。 */
  async function updatePost(id: number, input: PostWriteFields) {
    if (arguments.length !== 2) throw new TypeError("Expected post id and fields.");
    const { type, data } = normalizePostWrite(input);
    const target = postTarget(type);
    const map = mapper(type);
    return map(await rest.update({ target, id, data }));
  }
  /** 按指定起点逐页读取文章，偏移量与页码只能选择一种。 */
  function iteratePosts(args: PostQueryArgs = {}) {
    if (!isPlainObject(args)) throw new TypeError("Expected plain query fields.");
    const filters = structuredClone(args);
    if (filters.page !== undefined && filters.offset !== undefined) throw new TypeError("Choose page or offset.");
    /** 按需解析查询，将每个 REST 结果转换为文章模型。 */
    async function* posts() {
      const query = new PostQuery(filters);
      if (query.params.type === "attachment") {
        yield* attachments.iterateAttachments(attachmentQuery(query.params));
        return;
      }
      const request = postQueryInput(query);
      const type = query.params.type;
      const map = mapper(type);
      for await (const row of rest.iterate(request)) yield map(row);
    }
    return posts();
  }

  /** 使用通用资源写入流程创建文章或页面。 */
  async function createPost(input: PostWriteFields) {
    if (arguments.length !== 1 || !isPlainObject(input)) throw new TypeError("Expected one post object.");
    const { type: postType, data } = normalizePostWrite(input);
    const target = postTarget(postType);
    const map = mapper(postType);
    return map(await rest.create({ target, data }));
  }

  return {
    iteratePosts,
    queryPosts,
    updatePost,
    getPost,
    /** 按原生文章条件读取一页文章及分页信息。 */
    async getPosts(args: PostQueryArgs = {}) {
      const { posts, pagination } = await readPosts(args);
      return { items: posts, pagination };
    },
    createPost,
    /** 默认请求移入回收站，不在失败后切换为永久删除。 */
    async deletePost(id: number, postType = "post", force = false) {
      return rest.delete({ target: postTarget(postType), id, force });
    },
  };
}
