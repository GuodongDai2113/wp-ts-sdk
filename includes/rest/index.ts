import type { RestRequester } from "../../client/index.js";
import type { WordPressRegistry } from "../registry/index.js";
import {
  createResourceResolver,
  getResourceTargetConfig,
  getRestResources,
  type ResourceTarget,
  type TaxonomyResourceTarget,
} from "./definitions.js";
import { getResource, readResourcePage, prepareResourcePage, iterateResourcePages } from "./read/query.js";
import { createResource, updateResource, deleteResource } from "./write/mutation.js";
import type {
  ResourceGetInput,
  ResourceListInput,
  ResourceCreateInput,
  ResourceUpdateInput,
  ResourceDeleteInput,
  DeletionReceipt,
  DeleteResult,
  WordPressResourceEntity,
} from "./types.js";

export type {
  ResourceType,
  ResourceTarget,
  PostResourceTarget,
  TaxonomyResourceTarget,
  ResourceConfig,
} from "./definitions.js";
export type * from "./types.js";
export type { ListResult, Pagination } from "./response.js";
export {
  executeWordPressBatch,
  normalizeWordPressBatchError,
  type BatchLimits,
  type WordPressBatchSubresponse,
  type BatchExecutionOutcome,
  type BatchExecutionState,
  type WordPressBatchRequest,
  type WordPressBatchError,
} from "./batch.js";

/** 将原始 REST 资源操作绑定到指定站点，每次按当前注册表解析目标，保留响应中的扩展字段。 */
export function createWordPressRest(client: RestRequester, registry: WordPressRegistry) {
  /** 分类项及显式永久删除操作返回已验证的删除凭据。 */
  function remove(
    input: ResourceDeleteInput &
      ({ /** 分类项目标。 */ target: TaxonomyResourceTarget } | { /** 明确请求永久删除。 */ force: true }),
  ): Promise<DeletionReceipt<WordPressResourceEntity>>;
  /** 运行时才能确定删除模式时，通过 deleted 判断返回值。 */
  function remove(input: ResourceDeleteInput): Promise<DeleteResult<WordPressResourceEntity>>;
  /** 将调用绑定到本站点并按当前注册表解析目标。 */
  function remove(input: ResourceDeleteInput) {
    return deleteResource(client, input, registry);
  }
  return {
    /** 根据文章类型或分类法生成资源标识。 */
    resolve: createResourceResolver(registry),
    /** 枚举当前注册表可访问的资源配置。 */
    resources: () => getRestResources(registry),
    /** 重新解析资源标识，支持传入复制或反序列化后的对象。 */
    getConfig: (target: ResourceTarget) => getResourceTargetConfig(target, registry),
    /** 逐条遍历原始资源，保留扩展字段和选择的起始位置。 */
    iterate(input: ResourceListInput) {
      const filters = structuredClone(input);
      if (filters.page !== undefined && filters.offset !== undefined) throw new TypeError("Choose page or offset.");
      return iterateResourcePages(client, prepareResourcePage(filters, registry));
    },
    /** 按编号读取资源。 */
    get: (input: ResourceGetInput) => getResource(client, input, registry),
    /** 按筛选条件读取一页资源与分页信息。 */
    list: (input: ResourceListInput) => readResourcePage(client, input, registry),
    /** 校验原生写入字段后创建资源。 */
    create: (input: ResourceCreateInput) => createResource(client, input, registry),
    /** 按编号更新资源并检查父级关系。 */
    update: (input: ResourceUpdateInput) => updateResource(client, input, registry),
    /** 按资源类型执行回收或永久删除。 */
    delete: remove,
  };
}

/** 已绑定站点的 REST 资源操作集合。 */
export type WordPressRest = ReturnType<typeof createWordPressRest>;
