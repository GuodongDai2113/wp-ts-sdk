import { Post } from "../../models/post.js";

import { assertPositiveId } from "../../shared/validation.js";
import { isObject, text, integer } from "../../shared/objects.js";

/** 优先读取编辑上下文的原始值，只有原始值缺失时才回退到渲染结果。 */
export function content(value: unknown): string | undefined {
  return isObject(value) ? (text(value.raw) ?? text(value.rendered)) : text(value);
}

/** 复制分类关系，保留空数组和缺失字段的区别，避免错误编号参与后续写入。 */
function termIds(value: unknown): number[] {
  if (!Array.isArray(value)) throw new TypeError("Expected term IDs.");
  return value.map((id) => {
    assertPositiveId(id, "Term id");
    return id;
  });
}

/** 将 REST 文章或附件转换为核心对象。缺失字段保持未定义。 */
export function postFromRest(
  row: Record<string, unknown>,
  postType = "post",
  fields: Readonly<Record<string, string>> = { category: "categories", post_tag: "tags" },
): Post {
  assertPositiveId(row.id, "post.id");
  const taxonomies = Object.fromEntries(
    Object.entries(fields)
      .filter(([, field]) => Object.hasOwn(row, field) && row[field] !== undefined)
      .map(([key, field]) => [key, termIds(row[field])]),
  );
  return new Post(
    {
      /** 特色图片编号，零表示未设置。 */
      featuredMedia: integer(row.featured_media),
      /** 分类目录编号，保留空数组。 */
      categories: taxonomies.category,
      /** 只提供当前文章类型已注册且实际返回的分类字段。 */
      taxonomies: Object.keys(taxonomies).length ? taxonomies : undefined,
      /** 标签名称需要另行从分类项端点读取。 */
      tags: taxonomies.post_tag,
      /** 页面或文章模板。 */
      template: text(row.template),
      /** 显式返回的置顶状态。 */
      sticky: typeof row.sticky === "boolean" ? row.sticky : undefined,
      /** 文章形式。 */
      format: text(row.format),
      /** 文章编号。 */
      id: row.id,
      /** 端点省略类型时使用请求指定的文章类型。 */
      type: text(row.type) ?? postType,
      /** REST 返回的作者编号。 */
      author: integer(row.author),
      /** 本地发布时间。 */
      date: text(row.date),
      /** 格林尼治发布时间。 */
      dateGmt: text(row.date_gmt),
      /** 本地修改时间。 */
      modified: text(row.modified),
      /** 格林尼治修改时间。 */
      modifiedGmt: text(row.modified_gmt),
      /** 文章标题。 */
      title: content(row.title),
      /** 附件以描述作为正文。 */
      content: content(row.content) ?? content(row.description),
      /** 附件以说明作为摘要。 */
      excerpt: content(row.excerpt) ?? content(row.caption),
      /** 发布状态。 */
      status: text(row.status),
      /** 评论状态。 */
      commentStatus: text(row.comment_status),
      /** 通告状态。 */
      pingStatus: text(row.ping_status),
      /** 访问密码。 */
      password: text(row.password),
      /** 固定链接别名。 */
      slug: text(row.slug),
      /** 附件通过 post 指定关联文章。 */
      parent: integer(row.parent) ?? integer(row.post),
      /** 全局唯一标识。 */
      guid: content(row.guid),
      /** 菜单顺序。 */
      menuOrder: integer(row.menu_order),
      /** 附件的媒体类型。 */
      mimeType: text(row.mime_type ?? row.mimeType),
      /** 已公开的评论数量。 */
      commentCount: integer(row.comment_count),
      /** 保留服务端可见的元数据。 */
      meta: isObject(row.meta) ? row.meta : undefined,
    },
    row,
  );
}
