import { isJsonObject } from "../../shared/objects.js";
import { deletionResult } from "../endpoints.js";
import type { WordPressRegistry } from "../../registry/index.js";
import { validateHierarchy } from "./hierarchy.js";
import { getResourceTargetConfig, type ResourceConfig } from "../definitions.js";
import { type RestRequester } from "../../../client/index.js";
import { assertPositiveId } from "../../shared/validation.js";
import {
  type WordPressResourceEntity,
  type ResourceCreateInput,
  type ResourceUpdateInput,
  type ResourceDeleteInput,
} from "../types.js";
import { resolveDeleteForce, buildResourceBody } from "./validation.js";

/** 写入后核对服务器返回的对象和编号，避免把错误资源报告为本次写入结果。 */
function confirmWrite(data: WordPressResourceEntity, config: ResourceConfig, id?: number) {
  if (!isJsonObject(data)) throw new Error("Invalid resource write response.");
  assertPositiveId(data.id, "Response id");
  const name = config.type === "post" ? data.type : data.taxonomy;
  if ((id !== undefined && data.id !== id) || (name !== undefined && name !== config.wpName))
    throw new Error("Unexpected resource in write response.");
  return data;
}

/** 创建单个资源。 */
export async function createResource(
  client: RestRequester,
  input: ResourceCreateInput,
  registry: WordPressRegistry,
): Promise<WordPressResourceEntity> {
  const config = getResourceTargetConfig(input.target, registry);
  const body = structuredClone(buildResourceBody(config, input.data, true));
  if (Object.keys(body).length === 0)
    throw new Error("At least one applicable resource field is required to create a resource.");
  await validateHierarchy(client, config, [{ parent: body.parent as number | undefined }]);
  return client
    .request<WordPressResourceEntity>({
      method: "POST",
      path: `wp/v2/${config.route}`,
      body,
    })
    .then((response) => confirmWrite(response.data, config));
}

/** 更新单个资源。 */
export async function updateResource(
  client: RestRequester,
  input: ResourceUpdateInput,
  registry: WordPressRegistry,
): Promise<WordPressResourceEntity> {
  const id = input.id;
  assertPositiveId(id, "Resource id");
  const config = getResourceTargetConfig(input.target, registry);
  const body = structuredClone(buildResourceBody(config, input.data));
  if (Object.keys(body).length === 0) throw new Error("No update fields were provided.");
  await validateHierarchy(client, config, [{ id, parent: body.parent as number | undefined }]);
  return client
    .request<WordPressResourceEntity>({
      method: "POST",
      path: `wp/v2/${config.route}/${id}`,
      body,
    })
    .then((response) => confirmWrite(response.data, config, id));
}

/** 单条删除时按资源类型确定是否跳过回收站。 */
export async function deleteResource(client: RestRequester, input: ResourceDeleteInput, registry: WordPressRegistry) {
  const id = input.id;
  assertPositiveId(id, "Resource id");
  const config = getResourceTargetConfig(input.target, registry);
  const force = resolveDeleteForce(config, input.force);
  const { data } = await client.request({
    method: "DELETE",
    path: `wp/v2/${config.route}/${id}`,
    query: {
      force,
    },
  });
  return deletionResult<WordPressResourceEntity>(data, id, force);
}
