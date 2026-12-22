import type { ControllerQuery } from "./query.js";
import { contextQuery } from "./validation.js";
import { fieldCodec, collectionKeys } from "./codec.js";
import type { FieldMap } from "./codec.js";
import { bindRoute } from "./route.js";
import type { RouteDefinition } from "./route.js";
import { preparePagination, iterateCollection } from "./pagination.js";
import type { DeleteResult } from "./response.js";
import { deletionReceipt, deletionResult, toListResult } from "./response.js";
import type { QueryParameters, RestRequester } from "../../../client/index.js";
import { isObject, isPlainObject, compactObject } from "../../shared/objects.js";
import { assertPositiveId } from "../../shared/validation.js";

/** 每个资源独立声明路由、字段和可选的响应处理规则。 */
export interface ControllerDefinition extends RouteDefinition {
  /** 该端点的请求体与响应字段映射。 */
  fields?: FieldMap;
  /** 此端点在公共分页参数之外接受的查询字段映射。 */
  queryFields?: FieldMap;
  /** 排序值映射，避免更改调用方提供的自定义标识。 */
  orderFields?: FieldMap;
  /** 允许写入的 SDK 字段，未指定时由资源在调用前自行校验。 */
  writable?: readonly string[];
  /** 永久删除时根据请求路径核对非数字标识的资源快照。 */
  matchesDeletion?: (previous: Record<string, unknown>, path: string) => boolean;
  /** 根据端点协议确认回收结果，未配置时仅校验编号与回执结构。 */
  confirmsTrash?: (row: Record<string, unknown>) => boolean;
  /** 按端点解析媒体尺寸等嵌套对象，并可校验资源类型。 */
  decode?: (row: Record<string, unknown>) => Record<string, unknown>;
}

/** 创建接口级控制器，资源配置决定可用方法和字段，传输由客户端负责。 */
export function createController(client: RestRequester, definition: ControllerDefinition) {
  const send = bindRoute(client, definition);
  const bodyCodec = fieldCodec(definition.fields);
  const queryCodec = fieldCodec({ ...collectionKeys, ...definition.queryFields });
  const orderFields = new Map(Object.entries(definition.orderFields ?? {}));
  const transform = definition.decode;
  const { matchesDeletion, confirmsTrash } = definition;
  const writable = definition.writable && new Set(definition.writable);
  const formFields = definition.writable && new Set(definition.writable.map(bodyCodec.name));
  /** 转换查询键和已声明的排序值，保留端点独有的参数值。 */
  function encode(query: QueryParameters) {
    const values = queryCodec.encode(query);
    if (typeof values.orderby === "string") values.orderby = orderFields.get(values.orderby) ?? values.orderby;
    return values as QueryParameters;
  }
  /** 先检查响应形态，再执行资源指定的嵌套转换。 */
  function decode<T>(value: unknown): T {
    if (!isObject(value)) throw new TypeError("Expected a REST object.");
    const row = bodyCodec.decode(value);
    return (transform ? transform(row) : row) as T;
  }
  /** 读取集合本身或其单个子资源。 */
  async function get<T extends object>(path = "", query?: QueryParameters) {
    const { data } = await send({ method: "GET", query: query && encode(query) }, path);
    return decode<T>(data);
  }
  /** 提交单个资源或自定义动作，原始表单不经过 JSON 字段转换。 */
  async function post<T extends object>(body: object, path = "", query?: QueryParameters) {
    const raw = body instanceof FormData;
    if (!raw && !isPlainObject(body)) throw new TypeError("Expected a REST object or FormData.");
    const allowed = raw ? formFields : writable;
    if (allowed) {
      for (const key of raw ? body.keys() : Object.keys(body))
        if (!allowed.has(key) && !(raw && allowed.has("meta") && /^meta(?:\[[^[\]]+\])+$/.test(key)))
          throw new TypeError("Unsupported write field: " + key);
    }
    const payload = raw ? body : compactObject(bodyCodec.encode(body));
    if (!raw && !Object.keys(payload).length) throw new TypeError("Empty update.");
    const { data } = await send(
      { method: "POST", body: payload, ...(raw ? { bodyFormat: "raw" as const } : {}), query: query && encode(query) },
      path,
    );
    return decode<T>(data);
  }
  /** 读取不含分页头的数组集合。 */
  async function list<T>(query: QueryParameters = {}) {
    const { data } = await send({ method: "GET", query: encode(query) });
    if (!Array.isArray(data)) throw new TypeError("Expected a REST list.");
    return data.map(decode<T>);
  }
  /** 读取按注册标识索引的字典，兼容 PHP 返回的空数组。 */
  async function map<T>(query: QueryParameters = {}): Promise<Record<string, T>> {
    const { data } = await send({ method: "GET", query: encode(query) });
    if (Array.isArray(data) && !data.length) return {};
    if (!isObject(data)) throw new TypeError("Expected a REST map.");
    return Object.fromEntries(Object.entries(data).map(([key, row]) => [key, decode<T>(row)]));
  }
  /** 校验公共分页条件并返回转换后的单页记录及统计。 */
  async function page<T>(query: ControllerQuery = {}) {
    preparePagination(query);
    contextQuery(query.context);
    if (query.search !== undefined && typeof query.search !== "string") throw new TypeError("Invalid search.");
    const result = toListResult(await send<unknown[]>({ method: "GET", query: encode(query) }));
    return { ...result, items: result.items.map(decode<T>) };
  }
  /** 冻结调用方的筛选值，按分页头按需加载，保留显式的起始偏移。 */
  function iterate<T>(query: ControllerQuery = {}) {
    const filters = structuredClone(query);
    const window = preparePagination(filters);
    return iterateCollection<T>(
      (current, offset) => page<T>({ ...filters, page: current, offset, perPage: window.perPage }),
      window.page,
      window.offset,
      window.size,
    );
  }
  /** 显式确认后删除仅支持永久删除的资源，并返回删除前的快照。 */
  async function remove<T extends object>(path: string, confirm: true, query?: QueryParameters, expectedId?: number) {
    if (confirm !== true) throw new TypeError("Explicit permanent deletion confirmation required.");
    const { data } = await send({ method: "DELETE", query: query && encode(query) }, path);
    const receipt = deletionReceipt(data, expectedId);
    const previous = decode<Record<string, unknown>>(receipt.previous);
    if (matchesDeletion && !matchesDeletion(previous, path)) throw new Error("Deletion not confirmed.");
    return { ...receipt, previous: previous as T };
  }
  /** 对支持回收的编号资源执行一次删除，并依据用户指定的模式验证结果。 */
  async function deleteItem<T extends object>(id: number, force = false): Promise<DeleteResult<T>> {
    assertPositiveId(id, "Resource id");
    if (typeof force !== "boolean") throw new TypeError("Invalid force.");
    if (force) return remove<T>(String(id), true, { force }, id);
    const { data } = await send({ method: "DELETE", query: { force } }, String(id));
    const result = deletionResult<Record<string, unknown>>(data, id, false);
    const row = decode<Record<string, unknown>>(result);
    if (confirmsTrash && !confirmsTrash(row)) throw new Error("Unexpected trash response.");
    return row as T & { /** 回收时没有永久删除标志。 */ deleted?: never };
  }
  return { get, post, list, map, page, iterate, remove, delete: deleteItem };
}
