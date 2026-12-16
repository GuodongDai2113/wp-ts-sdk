import { termTarget, postTarget } from "../controllers/internal.js";
import type { ResourceTarget } from "../controllers/index.js";

import type { WordPressContext } from "../context.js";
import { isObject } from "../shared/objects.js";

/** 单个元数据键必须非空，保留键名原样。 */
function checkedKey(key: string) {
  if (typeof key !== "string" || !key.trim()) throw new TypeError("Expected a meta key.");
  return key;
}

/** 通过注册表定位文章或分类项，只操作服务端允许的 REST 元数据。 */
export function createMetaApi({ rest }: WordPressContext) {
  /** 不指定键时返回整个映射，未公开的字段返回 undefined。 */
  async function read(target: ResourceTarget, id: number, key?: string, context?: "edit" | "view") {
    if (key !== undefined) checkedKey(key);
    const { meta } = await rest.get({ target, id, context, fields: "id,meta" });
    if (Array.isArray(meta) && !meta.length && key === undefined) return {};
    if (!isObject(meta)) return undefined;
    if (key === undefined) return meta;
    return Object.hasOwn(meta, key) ? meta[key] : undefined;
  }

  /** 构造只含单个键的局部更新，其他元数据交给服务端保留。 */
  function patch(key: string, value: unknown) {
    if (value === undefined) throw new TypeError("Missing meta value.");
    return { meta: { [checkedKey(key)]: value } };
  }

  return {
    /** 读取文章元数据，可指定自定义文章类型和编辑上下文。 */
    async getPostMeta(id: number, key?: string, postType = "post", context?: "edit" | "view") {
      return read(postTarget(postType), id, key, context);
    },
    /** 更新单个文章元数据键。 */
    async updatePostMeta(id: number, key: string, value: unknown, postType = "post") {
      return rest.update({ target: postTarget(postType), id, data: patch(key, value) });
    },
    /** 通过 REST 的空值重置语义删除文章元数据。 */
    async deletePostMeta(id: number, key: string, postType = "post") {
      return rest.update({ target: postTarget(postType), id, data: patch(key, null) });
    },
    /** 读取分类项元数据，可指定分类法和编辑上下文。 */
    async getTermMeta(id: number, key?: string, taxonomy = "category", context?: "edit" | "view") {
      return read(termTarget(taxonomy), id, key, context);
    },
    /** 更新单个分类项元数据键。 */
    async updateTermMeta(id: number, key: string, value: unknown, taxonomy = "category") {
      return rest.update({ target: termTarget(taxonomy), id, data: patch(key, value) });
    },
    /** 请求服务端重置指定分类项元数据。 */
    async deleteTermMeta(id: number, key: string, taxonomy = "category") {
      return rest.update({ target: termTarget(taxonomy), id, data: patch(key, null) });
    },
  };
}
