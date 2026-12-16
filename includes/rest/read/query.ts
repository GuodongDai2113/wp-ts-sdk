import type { WordPressRegistry } from "../../registry/index.js";
import { iterateCollection } from "../iterate.js";
import { toListResult, type ListResult } from "../response.js";
import { getResourceTargetConfig } from "../definitions.js";
import type { RestRequester } from "../../../client/index.js";
import { assertOptionalNonNegativeId, assertPositiveId } from "../../shared/validation.js";
import { type ResourceGetInput, type ResourceListInput, type WordPressResourceEntity } from "../types.js";
import { collectionFields, validateCollection, buildResourceQuery } from "./filters.js";
/** 按集合字段清单校验并生成 REST 参数。 */
export function prepareResourcePage(input: ResourceListInput, registry: WordPressRegistry) {
  for (const key of Object.keys(input)) {
    if (key !== "target" && key !== "_fields" && !collectionFields.has(key))
      throw new TypeError("Unsupported REST query field: " + key);
  }
  const config = getResourceTargetConfig(input.target, registry);
  validateCollection(input, config);
  if (input.page !== undefined) assertPositiveId(input.page, "Page");
  assertOptionalNonNegativeId(input.offset, "Offset");
  if (input.page !== undefined && input.offset !== undefined) throw new TypeError("Choose page or offset.");
  // 层级分类法只接受页码。偏移模式显式发送窗口大小，保证计算和服务端一致。
  const size = input.per_page ?? 10;
  let { page, offset } = input;
  let skip = 0;
  if (config.type === "taxonomy" && config.hierarchical && offset !== undefined) {
    page = Math.floor(offset / size) + 1;
    assertPositiveId(page, "Page");
    skip = offset % size;
    offset = undefined;
  }
  const query = {
    ...buildResourceQuery(input, config, { page, per_page: input.offset === undefined ? input.per_page : size }),
    /** 偏移量模式仅发送 offset。 */
    ...(offset === undefined ? {} : { offset }),
    /** 仅请求指定的 REST 字段。 */
    _fields: input._fields,
  };
  return { path: `wp/v2/${config.route}`, query, page, offset, size, skip };
}

/** 保存已校验的路由、筛选参数和实际分页窗口。 */
type PreparedPage = ReturnType<typeof prepareResourcePage>;

/** 读取一个服务端分页窗口，保留筛选条件并确保页码和偏移量互斥。 */
function readWindow(client: RestRequester, request: PreparedPage, page?: number, offset?: number) {
  const query = {
    ...request.query,
    ...(page === undefined ? {} : { page }),
    ...(offset === undefined ? {} : { offset }),
  };
  return client.request<WordPressResourceEntity[]>({ method: "GET", path: request.path, query }).then(toListResult);
}

/** 单页偏移查询最多读取两页，跨页时仅拼接所需的记录，保留原始总数。 */
export async function executeResourcePage(
  client: RestRequester,
  request: PreparedPage,
): Promise<ListResult<WordPressResourceEntity>> {
  const first = await readWindow(client, request);
  const { skip, page } = request;
  if (!skip || page === undefined) return first;
  const items = first.items.slice(skip);
  if (page < first.pagination.totalPages) {
    const next = await readWindow(client, request, page + 1);
    items.push(...next.items.slice(0, skip));
  }
  return { items, pagination: first.pagination };
}

/** 遍历时仅裁掉首个窗口的前缀，后续每个服务端页面只读取一次。 */
export function iterateResourcePages(client: RestRequester, request: PreparedPage) {
  return iterateCollection(
    async (page, offset) => {
      const result = await readWindow(client, request, page, offset);
      if (request.skip && page === request.page) result.items = result.items.slice(request.skip);
      return result;
    },
    request.page,
    request.offset,
    request.size,
  );
}

/** 校验并读取单页 REST 集合。 */
export async function readResourcePage(client: RestRequester, input: ResourceListInput, registry: WordPressRegistry) {
  return executeResourcePage(client, prepareResourcePage(input, registry));
}

/** 按 ID 和可选编辑上下文读取单个资源，拒绝未知上下文，保留原始 Meta 值。 */
export async function getResource(
  client: RestRequester,
  input: ResourceGetInput,
  registry: WordPressRegistry,
): Promise<WordPressResourceEntity> {
  assertPositiveId(input.id, "Resource id");
  if (input.context !== undefined && input.context !== "view" && input.context !== "edit") {
    throw new TypeError("context must be view or edit.");
  }
  return client
    .request<WordPressResourceEntity>({
      method: "GET",
      path: `wp/v2/${getResourceTargetConfig(input.target, registry).route}/${input.id}`,
      query: { context: input.context, _fields: input._fields },
    })
    .then((response) => response.data);
}
