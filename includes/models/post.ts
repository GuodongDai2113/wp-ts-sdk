import { hydrateRemote } from "../shared/objects.js";

/** 对应 WordPress 7.2 的 class-wp-post.php，保存核心对象的原生字段。 */
export class WP_Post {
  /** 文章编号。 */
  ID: number;
  /** 作者编号（保留数据库字符串）。 */
  post_author?: string;
  /** 站点本地发布时间。 */
  post_date?: string;
  /** 格林尼治标准发布时间。 */
  post_date_gmt?: string;
  /** 文章正文。 */
  post_content?: string;
  /** 文章标题。 */
  post_title?: string;
  /** 文章摘要。 */
  post_excerpt?: string;
  /** 发布状态。 */
  post_status?: string;
  /** 评论开放状态。 */
  comment_status?: string;
  /** 通告开放状态。 */
  ping_status?: string;
  /** 文章访问密码。 */
  post_password?: string;
  /** 固定链接别名。 */
  post_name?: string;
  /** 待发送通告的地址。 */
  to_ping?: string;
  /** 已发送通告的地址。 */
  pinged?: string;
  /** 本地修改时间。 */
  post_modified?: string;
  /** 格林尼治标准修改时间。 */
  post_modified_gmt?: string;
  /** 过滤后保存的正文。 */
  post_content_filtered?: string;
  /** 父级文章编号。 */
  post_parent?: number;
  /** 全局唯一标识。 */
  guid?: string;
  /** 菜单显示顺序。 */
  menu_order?: number;
  /** 文章类型标识。 */
  post_type?: string;
  /** 附件媒体类型。 */
  post_mime_type?: string;
  /** 评论数量的字符串表示。 */
  comment_count?: string;
  /** 数据过滤上下文。 */
  filter?: string | null;

  /** 特色图片附件编号。 */
  featured_media?: number;
  /** REST 返回的分类目录编号，空数组表示没有关联。 */
  post_category?: number[];
  /** REST 返回的标签编号，与 PHP 动态属性 tags_input 中的标签名称区分。 */
  tag_ids?: number[];
  /** 页面或文章模板标识。 */
  template?: string;
  /** 普通文章置顶状态。 */
  sticky?: boolean;
  /** 文章形式。 */
  format?: string;
  /** 服务端公开的元数据。 */
  meta?: Record<string, unknown>;
  /** 原始响应保留自定义字段，不随对象枚举或默认序列化。 */
  declare readonly rest_fields?: Readonly<Record<string, unknown>>;

  /** 本地构造沿用核心默认值，远程构造只保留实际映射到的字段。 */
  constructor(data: Pick<WP_Post, "ID"> & Partial<Omit<WP_Post, "to_array">>, remote?: Record<string, unknown>) {
    this.ID = data.ID;
    if (remote) {
      hydrateRemote(this, data, remote);
      return;
    }
    this.post_category = data.post_category?.slice();
    this.tag_ids = data.tag_ids?.slice();
    this.meta = data.meta;
    this.featured_media = data.featured_media;
    this.template = data.template;
    this.sticky = data.sticky;
    this.format = data.format;
    this.post_author = data.post_author ?? "0";
    this.post_date = data.post_date ?? "0000-00-00 00:00:00";
    this.post_date_gmt = data.post_date_gmt ?? "0000-00-00 00:00:00";
    this.post_content = data.post_content ?? "";
    this.post_title = data.post_title ?? "";
    this.post_excerpt = data.post_excerpt ?? "";
    this.post_status = data.post_status ?? "publish";
    this.comment_status = data.comment_status ?? "open";
    this.ping_status = data.ping_status ?? "open";
    this.post_password = data.post_password ?? "";
    this.post_name = data.post_name ?? "";
    this.to_ping = data.to_ping ?? "";
    this.pinged = data.pinged ?? "";
    this.post_modified = data.post_modified ?? "0000-00-00 00:00:00";
    this.post_modified_gmt = data.post_modified_gmt ?? "0000-00-00 00:00:00";
    this.post_content_filtered = data.post_content_filtered ?? "";
    this.post_parent = data.post_parent ?? 0;
    this.guid = data.guid ?? "";
    this.menu_order = data.menu_order ?? 0;
    this.post_type = data.post_type ?? "post";
    this.post_mime_type = data.post_mime_type ?? "";
    this.comment_count = data.comment_count ?? "0";
    this.filter = data.filter ?? null;
  }
  /** 导出不含类方法的独立字段副本。 */
  to_array(): Omit<WP_Post, "to_array"> {
    return { ...this };
  }
}
