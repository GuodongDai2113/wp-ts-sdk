import { ObjectType, type ObjectTypeOptions } from "./object-type.js";

/** 文章类型的 REST 注册参数。 */
export interface PostTypeOptions extends ObjectTypeOptions {
  /** 文章功能配置，用于判断菜单顺序和文章形式等字段是否可用。 */
  supports?: false | string[] | Record<string, unknown>;
  /** 需要关联到此文章类型的分类法标识。 */
  taxonomies?: string[];
}

/** 描述文章类型的 REST 路由、可用功能和分类法关联。 */
export class PostType extends ObjectType {
  /** 当前类型支持的功能，显式传入假值时关闭默认功能。 */
  supports: false | string[] | Record<string, unknown>;
  /** 注册时声明的分类法标识，按首次出现的顺序去重。 */
  taxonomies: string[];

  /** 复制功能配置和分类法列表，避免外部修改影响注册结果。 */
  constructor(slug: string, args: PostTypeOptions = {}) {
    super(slug, args);
    this.supports = structuredClone(args.supports ?? []);
    this.taxonomies = [...new Set(args.taxonomies)];
  }
}
