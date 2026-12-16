import { ObjectType, type ObjectTypeOptions } from "./object-type.js";

/** 分类法使用共享 REST 参数，关联的对象类型由注册函数单独传入。 */
export type TaxonomyOptions = ObjectTypeOptions;

/** 描述分类法的 REST 路由及其关联的对象类型。 */
export class Taxonomy extends ObjectType {
  /** 关联的对象类型标识，用于解析文章控制器上的分类字段。 */
  types: string[];

  /** 将单个或多个对象类型转换为按注册顺序去重的独立列表。 */
  constructor(slug: string, types: string | string[], args: TaxonomyOptions = {}) {
    super(slug, args);
    this.types = [...new Set(typeof types === "string" ? [types] : types)];
  }
}
