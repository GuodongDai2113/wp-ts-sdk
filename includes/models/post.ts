import { hydrateRemote } from "../shared/objects.js";

/** 保留 REST 响应可映射的原生字段及扩展数据。 */
export class Post {
  /** 文章编号。 */
  id: number;
  /** 作者编号。 */
  author?: number;
  /** 站点本地发布时间。 */
  date?: string;
  /** 格林尼治标准发布时间。 */
  dateGmt?: string;
  /** 文章正文。 */
  content?: string;
  /** 文章标题。 */
  title?: string;
  /** 文章摘要。 */
  excerpt?: string;
  /** 发布状态。 */
  status?: string;
  /** 评论开放状态。 */
  commentStatus?: string;
  /** 通告开放状态。 */
  pingStatus?: string;
  /** 文章访问密码。 */
  password?: string;
  /** 固定链接别名。 */
  slug?: string;
  /** 本地修改时间。 */
  modified?: string;
  /** 格林尼治标准修改时间。 */
  modifiedGmt?: string;
  /** 父级文章编号。 */
  parent?: number;
  /** 全局唯一标识。 */
  guid?: string;
  /** 菜单显示顺序。 */
  menuOrder?: number;
  /** 文章类型标识。 */
  type?: string;
  /** 附件媒体类型。 */
  mimeType?: string;
  /** 评论数量。 */
  commentCount?: number;

  /** 特色图片附件编号。 */
  featuredMedia?: number;
  /** REST 返回的分类目录编号，空数组表示没有关联。 */
  categories?: number[];
  /** 按分类法标识保存响应中实际存在的分类项编号，空数组表示未关联。 */
  taxonomies?: Record<string, number[]>;
  /** REST 返回的标签编号，空数组表示无标签。 */
  tags?: number[];
  /** 页面或文章模板标识。 */
  template?: string;
  /** 普通文章置顶状态。 */
  sticky?: boolean;
  /** 文章形式。 */
  format?: string;
  /** 服务端公开的元数据。 */
  meta?: Record<string, unknown>;
  /** 原始响应保留自定义字段，不随对象枚举或默认序列化。 */
  declare readonly restFields?: Readonly<Record<string, unknown>>;

  /** 本地构造沿用核心默认值，远程构造只保留实际映射到的字段。 */
  constructor(data: Pick<Post, "id"> & Partial<Omit<Post, "toObject">>, remote?: Record<string, unknown>) {
    this.id = data.id;
    if (remote) {
      hydrateRemote(this, data, remote);
      return;
    }
    this.categories = data.categories?.slice();
    this.taxonomies = structuredClone(data.taxonomies);
    this.tags = data.tags?.slice();
    this.meta = data.meta;
    this.featuredMedia = data.featuredMedia;
    this.template = data.template;
    this.sticky = data.sticky;
    this.format = data.format;
    this.author = data.author ?? 0;
    this.date = data.date;
    this.dateGmt = data.dateGmt;
    this.content = data.content ?? "";
    this.title = data.title ?? "";
    this.excerpt = data.excerpt ?? "";
    this.status = data.status ?? "publish";
    this.commentStatus = data.commentStatus ?? "open";
    this.pingStatus = data.pingStatus ?? "open";
    this.password = data.password ?? "";
    this.slug = data.slug ?? "";
    this.modified = data.modified;
    this.modifiedGmt = data.modifiedGmt;
    this.parent = data.parent ?? 0;
    this.guid = data.guid ?? "";
    this.menuOrder = data.menuOrder ?? 0;
    this.type = data.type ?? "post";
    this.mimeType = data.mimeType ?? "";
    this.commentCount = data.commentCount ?? 0;
  }
  /** 导出不含类方法的独立字段副本。 */
  toObject(): Omit<Post, "toObject"> {
    return { ...this };
  }
}
