import type { PostTarget, TermTarget, Without } from "./resource.js";
import type { GetInput } from "./query.js";

/** Post 类型资源创建和更新共享的写入字段。 */
export interface PostBody {
  /** 主题提供的模板文件标识，空字符串恢复默认模板。 */
  template?: string;
  /** 普通文章的置顶状态。 */
  sticky?: boolean;
  /** 文章形式标识。 */
  format?: string;
  /** 作者编号。 */
  author?: number;
  /** 评论开放状态。 */
  commentStatus?: "open" | "closed";
  /** 通告开放状态。 */
  pingStatus?: "open" | "closed";
  /** 文章密码，空字符串清除密码。 */
  password?: string;
  /** 站点当地发布时间。 */
  date?: string;
  /** 格林尼治标准发布时间。 */
  dateGmt?: string;
  /** 按注册的分类法标识指定关联编号。 */
  taxonomies?: Record<string, number[]>;
  /** 标签编号，空数组清空关联。 */
  tags?: number[];
  /** 层级内容的父级编号，零表示顶级。 */
  parent?: number;
  /** 页面或支持该字段的自定义文章的排序值。 */
  menuOrder?: number;
  /** 文章、页面或产品标题。 */
  title?: string;
  /** 资源 slug。 */
  slug?: string;
  /** 文章、页面或产品状态。 */
  status?: string;
  /** 文章、页面或产品摘要。 */
  excerpt?: string;
  /** 直接传入的正文内容。 */
  content?: string;
  /** 特色媒体附件 id，0 表示清空。 */
  featuredMedia?: number;
  /** 分类 id 数组；映射字段由资源注册配置决定，空数组表示清空。 */
  categories?: number[];
  /** 目标 REST 资源已经注册并允许写入的 meta 字段。 */
  meta?: Record<string, unknown>;
}

/** Taxonomy 类型资源创建和更新共享的写入字段。 */
export interface TermBody {
  /** taxonomy 资源名称。 */
  name?: string;
  /** 资源 slug。 */
  slug?: string;
  /** taxonomy 资源描述。 */
  description?: string;
  /** taxonomy 父级 id，0 表示移除父级。 */
  parent?: number;
  /** 目标 REST taxonomy 已经注册并允许写入的 meta 字段。 */
  meta?: Record<string, unknown>;
}

/** 资源写入能够处理的两类数据联合。 */
export type ResourceBodyInput = PostBody | TermBody;

/** 单条资源创建输入。 */
export type CreateInput =
  | {
      /** 文章目标。 */ target: PostTarget;
      /** 文章写入字段。 */ data: PostBody & Without<Omit<TermBody, keyof PostBody>>;
    }
  | {
      /** 分类项目标。 */ target: TermTarget;
      /** 分类项写入字段。 */ data: TermBody & Without<Omit<PostBody, keyof TermBody>>;
    };

/** 单条资源更新输入。 */
export type UpdateInput = CreateInput & { /** 待更新记录编号。 */ id: number };

/** 单条资源删除输入。 */
export interface DeleteInput extends Pick<GetInput, "target" | "id"> {
  /** 仅文章类型可选择永久删除，分类项始终直接删除。 */
  force?: boolean;
}
