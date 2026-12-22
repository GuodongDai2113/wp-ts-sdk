export type { NativeSelection, NativePageOptions } from "./collection.js";
import type { WordPressContext } from "../context.js";
import { discovery } from "./discovery.js";
export type { RestFieldSchema, RestRouteSchema, RestIndex } from "./discovery.js";
import { contentResources } from "./resources.js";
import { editorResources } from "./editor.js";
import { siteResources } from "./site.js";
import { nativeTransport, numeric, type NativeOptions, type NativeSend } from "./transport.js";
export type { NativeRecord, NativeQuery, NativeValue, NativeBody, NativeOptions } from "./transport.js";
export type * from "./models.js";
export type {
  NativeCommentFields as CommentFields,
  NativeSearchHit as SearchHit,
  NativeBlockType as BlockTypeDefinition,
} from "./models.js";
export type { NativeContent } from "./resources.js";
export type { RenderedBlock, EntityDefinition } from "./editor.js";
export type { HealthTest, MediaSubSize, ApplicationPassword, CreatedApplicationPassword } from "./site.js";

/** 通过原生对象路由读写已注册的用户和评论元数据。 */
function metadata(send: NativeSend, base: string) {
  /** 只提交单个字段，空值表示重置。 */
  function update(id: number, key: string, value: unknown, options?: NativeOptions) {
    if (!key.trim() || value === undefined) throw new TypeError("Missing meta key or value.");
    return send("POST", base + "/" + numeric(id), undefined, { meta: { [key]: value } }, options);
  }
  return {
    /** 仅请求元数据字段，未指定键时返回整个映射。 */
    async get(id: number, key?: string, options?: NativeOptions) {
      const { data } = await send("GET", base + "/" + numeric(id), { _fields: "id,meta" }, undefined, options);
      const meta = data.meta;
      if (!meta) return undefined;
      if (key === undefined) return Array.isArray(meta) ? {} : meta;
      return Object.hasOwn(meta, key) ? meta[key] : undefined;
    },
    update,
    /** 使用 WordPress 的空值重置语义。 */
    delete: (id: number, key: string, options?: NativeOptions) => update(id, key, null, options),
  };
}
/** 创建与业务层共用客户端的原生接口，保留服务端字段名和分页头。 */
export function createNativeApi(context: WordPressContext) {
  const send = nativeTransport(context.client);
  return {
    ...contentResources(send),
    ...editorResources(send),
    ...siteResources(send),
    /** 站点索引与资源注册。 */ discovery: discovery(context, send),
    /** 用户元数据。 */ userMeta: metadata(send, "wp/v2/users"),
    /** 评论元数据。 */ commentMeta: metadata(send, "wp/v2/comments"),
  };
}
/** 完整的原生端点集合。 */
export type NativeApi = ReturnType<typeof createNativeApi>;
