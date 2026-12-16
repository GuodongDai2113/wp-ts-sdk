import { hydrateRemote } from "../shared/objects.js";

/** 保留 REST 响应可映射的原生字段及扩展数据。 */
export class Term {
  /** 分类项编号。 */
  id: number;
  /** 分类项名称。 */
  name?: string;
  /** 固定链接别名。 */
  slug?: string;
  /** 分类法标识。 */
  taxonomy?: string;
  /** 分类项描述。 */
  description?: string;
  /** 父级分类项编号。 */
  parent?: number;
  /** 关联对象数量。 */
  count?: number;

  /** 服务端公开的元数据。 */
  meta?: Record<string, unknown>;
  /** 原始响应保留自定义字段，不随对象枚举或默认序列化。 */
  declare readonly restFields?: Readonly<Record<string, unknown>>;

  /** 本地构造沿用核心默认值，远程构造只保留实际映射到的字段。 */
  constructor(data: Pick<Term, "id"> & Partial<Omit<Term, "toObject">>, remote?: Record<string, unknown>) {
    this.id = data.id;
    if (remote) {
      hydrateRemote(this, data, remote);
      return;
    }
    this.meta = data.meta;
    this.name = data.name ?? "";
    this.slug = data.slug ?? "";
    this.taxonomy = data.taxonomy ?? "";
    this.description = data.description ?? "";
    this.parent = data.parent ?? 0;
    this.count = data.count ?? 0;
  }
  /** 导出不含类方法的独立字段副本。 */
  toObject(): Omit<Term, "toObject"> {
    return { ...this };
  }
}
