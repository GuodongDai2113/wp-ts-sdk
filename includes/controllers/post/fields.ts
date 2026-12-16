import { commonFields } from "../content/fields.js";
import { fieldCodec } from "../core/codec.js";
import type { PostBody } from "../contracts/mutation.js";
import type { PostListInput } from "../contracts/query.js";

/** 动态分类关联通过注册表生成实际字段。 */
export const taxonomyKeys = ["categories", "tags", "taxonomies"] as const;
/** 不直接编码的文章查询条件。 */
export const postTaxonomyKeys = [...taxonomyKeys, "categoriesExclude", "tagsExclude", "taxQuery"] as const;
/** 文章查询字段。 */
export const postQueryFields = {
  ...commonFields,
  /** 仅筛选普通文章的置顶状态。 */
  sticky: "sticky",
  /** 禁止将置顶文章提前显示。 */
  ignoreSticky: "ignore_sticky",
  /** 根据页面排序值筛选。 */
  menuOrder: "menu_order",
  /** 文章作者编号。 */
  author: "author",
  /** 排除指定作者的文章。 */
  authorExclude: "author_exclude",
  /** 排除指定父级的子页面。 */
  parentExclude: "parent_exclude",
  /** 文章修改时间下限。 */
  modifiedAfter: "modified_after",
  /** 文章修改时间上限。 */
  modifiedBefore: "modified_before",
  /** 仅返回此时间之后发布的文章。 */
  after: "after",
  /** 仅返回此时间之前发布的文章。 */
  before: "before",
  /** 单个或多个资源状态。 */
  status: "status",
} as const satisfies Record<
  Exclude<keyof PostListInput, "target" | "post" | "hideEmpty" | (typeof postTaxonomyKeys)[number]>,
  string
>;
/** 文章查询字段的转换器。 */
export const postQueryCodec = fieldCodec(postQueryFields);
/** 文章写入字段。 */
export const postBodyFields = {
  /** 主题提供的模板文件标识，空字符串恢复默认模板。 */
  template: "template",
  /** 普通文章的置顶状态。 */
  sticky: "sticky",
  /** 文章形式标识。 */
  format: "format",
  /** 作者编号。 */
  author: "author",
  /** 评论开放状态。 */
  commentStatus: "comment_status",
  /** 通告开放状态。 */
  pingStatus: "ping_status",
  /** 文章密码，空字符串清除密码。 */
  password: "password",
  /** 站点当地发布时间。 */
  date: "date",
  /** 格林尼治标准发布时间。 */
  dateGmt: "date_gmt",
  /** 层级内容的父级编号，零表示顶级。 */
  parent: "parent",
  /** 页面或支持该字段的自定义文章的排序值。 */
  menuOrder: "menu_order",
  /** 文章、页面或产品标题。 */
  title: "title",
  /** 资源 slug。 */
  slug: "slug",
  /** 文章、页面或产品状态。 */
  status: "status",
  /** 文章、页面或产品摘要。 */
  excerpt: "excerpt",
  /** 直接传入的正文内容。 */
  content: "content",
  /** 特色媒体附件 id，0 表示清空。 */
  featuredMedia: "featured_media",
  /** 目标 REST 资源已经注册并允许写入的 meta 字段。 */
  meta: "meta",
} as const satisfies Record<Exclude<keyof PostBody, (typeof taxonomyKeys)[number]>, string>;
/** 文章写入字段的转换器。 */
export const postBodyCodec = fieldCodec(postBodyFields);
