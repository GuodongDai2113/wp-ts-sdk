import { WP_Post } from "../models/post.js";
import { WP_Term } from "../models/term.js";
import { assertPositiveId } from "../shared/validation.js";
import { isJsonObject } from "../shared/objects.js";

/** 读取可选字符串，保留空字符串和原始 HTML。 */
function text(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** 优先读取编辑上下文的原始值，只有原始值缺失时才回退到渲染结果。 */
function content(value: unknown): string | undefined {
  return isJsonObject(value) ? (text(value.raw) ?? text(value.rendered)) : text(value);
}

/** 将站点本地时间和 GMT 时间分别转换为数据库格式，避免经过本机时区。 */
function date(value: unknown): string | undefined {
  return text(value)?.replace(/^(\d{4}-\d\d-\d\d)T(\d\d:\d\d:\d\d)Z?$/, "$1 $2");
}

/** 仅接收安全整数，避免错误响应污染模型的数值字段。 */
function integer(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) ? value : undefined;
}

/** 复制分类关系，保留空数组和缺失字段的区别，避免错误编号参与后续写入。 */
function termIds(value: unknown): number[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new TypeError("Expected term IDs.");
  return value.map((id) => {
    assertPositiveId(id, "Term id");
    return id;
  });
}

/** 将 REST 文章或附件转换为核心对象。缺失字段保持未定义。 */
export function postFromRest(row: Record<string, unknown>, postType = "post"): WP_Post {
  assertPositiveId(row.id, "post.id");
  return new WP_Post(
    {
      /** 特色图片编号，零表示未设置。 */
      featured_media: integer(row.featured_media),
      /** 分类目录编号，保留空数组。 */
      post_category: termIds(row.categories),
      /** 标签名称需要另行从分类项端点读取。 */
      tag_ids: termIds(row.tags),
      /** 页面或文章模板。 */
      template: text(row.template),
      /** 显式返回的置顶状态。 */
      sticky: typeof row.sticky === "boolean" ? row.sticky : undefined,
      /** 文章形式。 */
      format: text(row.format),
      /** 文章编号。 */
      ID: row.id,
      /** 端点省略类型时使用请求指定的文章类型。 */
      post_type: text(row.type) ?? postType,
      /** 数据库中的作者编号为字符串。 */
      post_author: integer(row.author)?.toString(),
      /** 本地发布时间。 */
      post_date: date(row.date),
      /** 格林尼治发布时间。 */
      post_date_gmt: date(row.date_gmt),
      /** 本地修改时间。 */
      post_modified: date(row.modified),
      /** 格林尼治修改时间。 */
      post_modified_gmt: date(row.modified_gmt),
      /** 文章标题。 */
      post_title: content(row.title),
      /** 附件以描述作为正文。 */
      post_content: content(row.content) ?? content(row.description),
      /** 附件以说明作为摘要。 */
      post_excerpt: content(row.excerpt) ?? content(row.caption),
      /** 发布状态。 */
      post_status: text(row.status),
      /** 评论状态。 */
      comment_status: text(row.comment_status),
      /** 通告状态。 */
      ping_status: text(row.ping_status),
      /** 访问密码。 */
      post_password: text(row.password),
      /** 固定链接别名。 */
      post_name: text(row.slug),
      /** 附件通过 post 指定关联文章。 */
      post_parent: integer(row.parent) ?? integer(row.post),
      /** 全局唯一标识。 */
      guid: content(row.guid),
      /** 菜单顺序。 */
      menu_order: integer(row.menu_order),
      /** 附件的媒体类型。 */
      post_mime_type: text(row.mime_type),
      /** 已公开的评论数量。 */
      comment_count: integer(row.comment_count)?.toString(),
      /** 保留服务端可见的元数据。 */
      meta: isJsonObject(row.meta) ? row.meta : undefined,
    },
    row,
  );
}

/** 将 REST 分类项转换为核心对象，分类关系编号与分类项编号分别读取。 */
export function termFromRest(row: Record<string, unknown>, taxonomy = "category"): WP_Term {
  assertPositiveId(row.id, "term.id");
  return new WP_Term(
    {
      /** 分类项编号。 */
      term_id: row.id,
      /** 所属分类法。 */
      taxonomy: text(row.taxonomy) ?? taxonomy,
      /** 分类项名称。 */
      name: text(row.name),
      /** 固定链接别名。 */
      slug: text(row.slug),
      /** 分类项描述。 */
      description: text(row.description),
      /** 上级分类项。 */
      parent: integer(row.parent),
      /** 已关联的对象数量。 */
      count: integer(row.count),
      /** 别名分组。 */
      term_group: integer(row.term_group),
      /** 分类法关联编号。 */
      term_taxonomy_id: integer(row.term_taxonomy_id),
      /** 保留服务端可见的元数据。 */
      meta: isJsonObject(row.meta) ? row.meta : undefined,
    },
    row,
  );
}
