import type { RestRequester } from "../../../client/index.js";
import { assertPositiveId } from "../../shared/validation.js";
import { confirmResource } from "./identity.js";
import { deletionResult } from "../core/response.js";
import { getResourceTargetConfig } from "./resolver.js";
import { bindRoute } from "../core/route.js";
import { validateHierarchy } from "./hierarchy.js";
import { buildResourceBody } from "./body.js";
import type { ResourceSource, ResourceConfig, ResourceEntity } from "../contracts/resource.js";
import type { CreateInput, UpdateInput, DeleteInput } from "../contracts/mutation.js";

/** 将删除意图转换为原生 REST 参数。分类项没有回收站，文章默认移入回收站。 */
function resolveDeleteForce(config: ResourceConfig, force?: boolean): boolean {
  if (force !== undefined && typeof force !== "boolean") throw new TypeError("Invalid force.");
  if (!config.capabilities.trash) {
    if (force === false)
      throw new TypeError("Resources of this type cannot be trashed. Omit force for permanent deletion.");
    return true;
  }
  return force === true;
}

/** 创建和更新使用相同的请求快照、父链检查与身份校验，以操作类型决定路径。 */
async function save(client: RestRequester, input: CreateInput, source: ResourceSource, id?: number) {
  const config = getResourceTargetConfig(input.target, source);
  const send = bindRoute(client, config);
  const body = buildResourceBody(config, input.data, id === undefined);
  if (!Object.keys(body).length) throw new Error("No applicable resource fields were provided.");
  await validateHierarchy(send, id, body.parent);
  const { data } = await send<ResourceEntity>({ method: "POST", body }, id === undefined ? "" : String(id));
  return confirmResource(data, config, "write", id);
}

/** 在资源集合创建记录，外部传入的编号不能改变请求路径。 */
export function createResource(client: RestRequester, input: CreateInput, source: ResourceSource) {
  return save(client, input, source);
}

/** 更新前检查目标编号，缺失时不得退化为创建请求。 */
export async function updateResource(client: RestRequester, input: UpdateInput, source: ResourceSource) {
  const id = input.id;
  assertPositiveId(id, "Resource id");
  return save(client, input, source, id);
}

/** 删除后同时验证操作模式、资源编号和响应中的类型标识。 */
export async function deleteResource(client: RestRequester, input: DeleteInput, source: ResourceSource) {
  const id = input.id;
  assertPositiveId(id, "Resource id");
  const config = getResourceTargetConfig(input.target, source);
  const force = resolveDeleteForce(config, input.force);
  const { data } = await bindRoute(client, config)({ method: "DELETE", query: { force } }, String(id));
  const result = deletionResult<ResourceEntity>(data, id, force);
  confirmResource(result.deleted ? result.previous : result, config, "delete", id);
  // 仅编号正确无法证明记录已进入回收站。
  if (!result.deleted && result.status !== "trash") throw new Error("Unexpected trash response.");
  return result;
}
