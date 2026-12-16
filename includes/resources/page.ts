import { isPlainObject } from "../shared/objects.js";
import type { createPostApi } from "./post/index.js";
import type { PostQueryArgs } from "../models/post-query.js";
import type { PostWriteFields } from "./post/fields.js";
/** 页面查询复用文章条件，排除普通文章专用的置顶筛选。 */
export type PageQueryArgs = Omit<PostQueryArgs, "type" | "mimeType" | "sticky" | "ignoreSticky">;
/** 页面写入使用固定类型，排除置顶与文章形式。 */
export type PageFields = Omit<PostWriteFields, "type" | "sticky" | "format">;

/** 校验原始参数后再展开，防止日期或集合被转换为空对象。 */
function pageInput<T extends object>(input: T) {
  if (!isPlainObject(input)) throw new TypeError("Expected page fields.");
  return { ...input, type: "page" };
}

/** 固定页面类型，复用文章操作的校验、分页和结果映射。 */
export function createPageApi({
  getPost,
  getPosts,
  iteratePosts,
  createPost,
  updatePost,
  deletePost,
}: ReturnType<typeof createPostApi>) {
  return {
    /** 读取单个页面，支持编辑上下文。 */
    async getPage(id: number, context?: "edit" | "view") {
      return getPost(id, "page", context);
    },
    /** 分页查询页面，可按父级、排序值、时间和状态筛选。 */
    async getPages(args: PageQueryArgs = {}) {
      return getPosts(pageInput(args));
    },
    /** 逐条遍历页面。 */
    iteratePages: (args: PageQueryArgs = {}) => iteratePosts(pageInput(args)),
    /** 创建页面并沿用文章写入的父级检查。 */
    createPage: (input: PageFields) => createPost(pageInput(input)),
    /** 修改指定页面，路径编号优先于任何外部字段。 */
    updatePage: (id: number, input: PageFields) => updatePost(id, pageInput(input)),
    /** 删除页面，默认请求回收。 */
    deletePage: (id: number, force = false) => deletePost(id, "page", force),
  };
}
