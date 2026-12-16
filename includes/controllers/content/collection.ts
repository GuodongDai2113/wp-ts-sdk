import type { RestRequester } from "../../../client/index.js";
import type { ResourceSource, ResourceEntity } from "../contracts/resource.js";
import { getResourceTargetConfig } from "./resolver.js";
import { bindRoute } from "../core/route.js";
import { confirmResource } from "./identity.js";
import { toListResult } from "../core/response.js";
import type { ResourceListInput, GetInput } from "../contracts/query.js";
import { assertPositiveId } from "../../shared/validation.js";
import { preparePagination, iterateCollection, readPage } from "../core/pagination.js";
import { buildResourceQuery } from "./filters.js";

/** 编译单次查询，固定此次遍历的端点、窗口和筛选条件。 */
export function prepareResourcePage(client: RestRequester, input: ResourceListInput, source: ResourceSource) {
  const config = getResourceTargetConfig(input.target, source);
  const window = preparePagination(input, !config.capabilities.offset);
  const query = buildResourceQuery(
    { ...input, page: window.page, offset: window.offset, perPage: window.perPage },
    config,
  );
  return { config, send: bindRoute(client, config), query, fields: input.fields, ...window };
}

/** 保存已校验的路由、筛选参数和实际分页窗口。 */
type PreparedPage = ReturnType<typeof prepareResourcePage>;

/** 读取一个服务端分页窗口，保留筛选条件并确保页码和偏移量互斥。 */
async function readWindow(request: PreparedPage, page?: number, offset?: number) {
  const query = {
    ...request.query,
    ...(page === undefined ? {} : { page }),
    ...(offset === undefined ? {} : { offset }),
  };
  const response = await request.send<ResourceEntity[]>({ method: "GET", query });
  const result = toListResult(response);
  for (const item of result.items) confirmResource(item, request.config, "read", undefined, request.fields);
  return result;
}

/** 遍历时仅裁掉首个窗口的前缀，后续每个服务端页面只读取一次。 */
export function iterateResourcePages(request: PreparedPage) {
  return iterateCollection(
    async (page, offset) => {
      const result = await readWindow(request, page, offset);
      if (request.skip && page === request.page) result.items = result.items.slice(request.skip);
      return result;
    },
    request.page,
    request.offset,
    request.size,
  );
}

/** 单页读取按需拼接跨窗口的记录。 */
export async function readResourcePage(client: RestRequester, input: ResourceListInput, source: ResourceSource) {
  const request = prepareResourcePage(client, input, source);
  return readPage(request, (page) => readWindow(request, page));
}
/** 按 id 和可选编辑上下文读取单个资源，拒绝未知上下文，保留原始 Meta 值。 */
export async function getResource(
  client: RestRequester,
  input: GetInput,
  source: ResourceSource,
): Promise<ResourceEntity> {
  const { id, context, fields } = input;
  assertPositiveId(id, "Resource id");
  if (fields !== undefined && typeof fields !== "string") throw new TypeError("Invalid fields.");
  if (context !== undefined && context !== "view" && context !== "edit") {
    throw new TypeError("context must be view or edit.");
  }
  const config = getResourceTargetConfig(input.target, source);
  const { data } = await bindRoute(client, config)<ResourceEntity>(
    {
      method: "GET",
      query: { context, _fields: fields },
    },
    String(id),
  );
  return confirmResource(data, config, "read", id, fields);
}
