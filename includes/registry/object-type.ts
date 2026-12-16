/** 文章类型与分类法共用的 REST 注册参数。 */
export interface ObjectTypeOptions {
  /** 是否支持父子层级，影响父级查询和写入校验。 */
  hierarchical?: boolean;
  /** 是否通过 REST 接口公开。 */
  showInRest?: boolean;
  /** 资源路由段，未指定时使用注册标识。 */
  restBase?: string;
  /** 资源所属的 REST 命名空间。 */
  restNamespace?: string;
  /** 是否为使用内置路由和可见性规则的核心类型。 */
  builtIn?: boolean;
}

/** 供注册表解析 REST 路由和层级关系的共享定义。 */
export abstract class ObjectType {
  /** 文章类型或分类法的注册标识。 */
  readonly slug: string;
  /** 是否允许资源具有父级。 */
  hierarchical: boolean;
  /** 是否允许通过 REST 接口访问。 */
  showInRest: boolean;
  /** 集合路由段，未指定时使用注册标识。 */
  restBase: string;
  /** 资源所属的 REST 命名空间，默认使用核心命名空间。 */
  restNamespace: string;
  /** 是否为核心内置类型，用于区分专用资源与扩展资源。 */
  builtIn: boolean;

  /** 初始化路由信息，是否公开由 showInRest 独立控制。 */
  protected constructor(slug: string, args: ObjectTypeOptions) {
    this.slug = slug;
    this.hierarchical = args.hierarchical ?? false;
    this.showInRest = args.showInRest ?? false;
    this.restBase = args.restBase || slug;
    this.restNamespace = args.restNamespace || "wp/v2";
    this.builtIn = args.builtIn ?? false;
  }
}
