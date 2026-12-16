import { createController } from "../core/controller.js";
import type { ControllerDefinition } from "../core/controller.js";
import type { RestRequester } from "../../../client/index.js";
import type { ResourceSource, ResourceTarget, TermTarget, ResourceEntity } from "../contracts/resource.js";
import { createResourceResolver, getResourceTargetConfig, getRestResources } from "./resolver.js";
import { getResource, readResourcePage, prepareResourcePage, iterateResourcePages } from "./collection.js";
import { createResource, updateResource, deleteResource } from "./mutation.js";
import type { GetInput, ResourceListInput } from "../contracts/query.js";
import type { CreateInput, UpdateInput, DeleteInput } from "../contracts/mutation.js";
import type { DeletionReceipt, DeleteResult } from "../core/response.js";

/** 将原始 REST 资源操作绑定到指定站点，每次按当前注册表解析目标，保留响应中的扩展字段。 */
export function createWordPressRest(client: RestRequester, source: ResourceSource) {
  /** 分类项及显式永久删除操作返回已验证的删除凭据。 */
  function remove(
    input: DeleteInput & ({ /** 分类项目标。 */ target: TermTarget } | { /** 明确请求永久删除。 */ force: true }),
  ): Promise<DeletionReceipt<ResourceEntity>>;
  /** 运行时才能确定删除模式时，通过 deleted 判断返回值。 */
  function remove(input: DeleteInput): Promise<DeleteResult<ResourceEntity>>;
  /** 将调用绑定到本站点并按当前注册表解析目标。 */
  function remove(input: DeleteInput) {
    return deleteResource(client, input, source);
  }
  return {
    /** 使用当前站点客户端绑定资源自定义的 REST 接口。 */
    controller: (definition: ControllerDefinition) => createController(client, definition),
    /** 根据文章类型或分类法生成资源标识。 */
    resolve: createResourceResolver(source),
    /** 枚举当前注册表可访问的资源配置。 */
    resources: () => getRestResources(source),
    /** 重新解析资源标识，支持传入复制或反序列化后的对象。 */
    getConfig: (target: ResourceTarget) => getResourceTargetConfig(target, source),
    /** 逐条遍历原始资源，保留扩展字段和选择的起始位置。 */
    iterate(input: ResourceListInput) {
      // 分页准备会同步编码所有筛选字段，迭代器只保留编码后的参数和端点快照。
      return iterateResourcePages(prepareResourcePage(client, input, source));
    },
    /** 按编号读取资源。 */
    get: (input: GetInput) => getResource(client, input, source),
    /** 按筛选条件读取一页资源与分页信息。 */
    list: (input: ResourceListInput) => readResourcePage(client, input, source),
    /** 校验原生写入字段后创建资源。 */
    create: (input: CreateInput) => createResource(client, input, source),
    /** 按编号更新资源并检查父级关系。 */
    update: (input: UpdateInput) => updateResource(client, input, source),
    /** 按资源类型执行回收或永久删除。 */
    delete: remove,
  };
}

/** 已绑定站点的 REST 资源操作集合。 */
export type WordPressRest = ReturnType<typeof createWordPressRest>;
