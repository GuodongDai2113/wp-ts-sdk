import { commonFields } from "../content/fields.js";
import { fieldCodec } from "../core/codec.js";
import type { TermBody } from "../contracts/mutation.js";
import type { TermListInput, PostExclusiveFields } from "../contracts/query.js";

/** 分类项查询字段。 */
export const termQueryFields = {
  ...commonFields,
  /** 只查询与指定文章关联的分类项。 */
  post: "post",
  /** taxonomy 查询是否隐藏没有关联对象的空术语。 */
  hideEmpty: "hide_empty",
} as const satisfies Record<Exclude<keyof TermListInput, "target" | keyof PostExclusiveFields>, string>;
/** 分类项查询字段的转换器。 */
export const termQueryCodec = fieldCodec(termQueryFields);
/** 分类项写入字段。 */
export const termBodyFields = {
  /** taxonomy 资源名称。 */
  name: "name",
  /** 资源 slug。 */
  slug: "slug",
  /** taxonomy 资源描述。 */
  description: "description",
  /** taxonomy 父级 id，0 表示移除父级。 */
  parent: "parent",
  /** 目标 REST taxonomy 已经注册并允许写入的 meta 字段。 */
  meta: "meta",
} as const satisfies Record<keyof TermBody, string>;
/** 分类项写入字段的转换器。 */
export const termBodyCodec = fieldCodec(termBodyFields);
