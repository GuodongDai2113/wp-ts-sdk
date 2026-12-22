import type { ResponseType } from "./response.js";

/** 底层 HTTP 传输支持的方法。 */
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";

/** 查询参数允许使用的基本值。 */
export type QueryPrimitive = string | number | boolean | null | undefined;

/** 数组元素按顺序写入带 [] 后缀的同名参数，空数组不生成查询项。 */
export type QueryValue = QueryPrimitive | readonly QueryPrimitive[];

/** 通用查询参数集合。 */
export type QueryParameters = Readonly<Record<string, QueryValue>>;

/** 经上层规范化后交给 HTTP 传输器执行的请求。 */
export interface NormalizedRequest {
  /** 请求使用的 HTTP 方法。 */
  method: HttpMethod;
  /** 包含查询参数的完整请求 URL。 */
  url: string;
  /** 已合并的请求头。 */
  headers: Readonly<Record<string, string>>;
  /** 可直接交给 Fetch 的请求体。流式请求体只能发送一次。 */
  body?: BodyInit;
  /** 请求超时时间，单位为毫秒。 */
  timeoutMs: number;
  /** 请求允许的重试次数，不包含首次请求。 */
  retryAttempts: number;
  /** 响应体允许读取的最大字节数。 */
  maxResponseBytes: number;
  /** 响应解析模式；默认依据内容类型解析 JSON、文本或二进制。 */
  responseType?: ResponseType;
  /** 匿名请求禁止 Fetch 自动附带站点凭据。 */
  credentials?: RequestCredentials;
  /** 外部取消信号。 */
  signal?: AbortSignal;
  /** 包含重试等待的总时限，单位毫秒。 */ totalTimeoutMs?: number;
}

/** 客户端默认通信策略；所有值均由构造参数提供，不读取进程环境。 */
export interface CommunicationOptions {
  /** 每次尝试的完整超时，包含响应体读取，单位毫秒。 */
  requestTimeoutMs: number;
  /** GET、HEAD 临时失败时的默认重试次数，不含首次请求。 */
  retryAttempts: number;
  /** 指数退避的基础延迟，单位毫秒。 */
  retryDelayMs: number;
}

/** 调用方传入的请求定义。 */
export interface RestRequest<TBody = unknown> {
  /** 请求使用的 HTTP 方法。 */
  method: HttpMethod;
  /** 相对于 WordPress REST 根目录的 API 路径。 */
  path: string;
  /** 可选查询参数。 */
  query?: QueryParameters;
  /** 可选请求头；认证头由传输层统一管理。 */
  headers?: Readonly<Record<string, string>>;
  /** 可选请求体；原生 BodyInit 默认直接发送，其余值序列化为 JSON。 */
  body?: TBody;
  /** 显式指定 JSON 或原始请求体；JSON 模式可发送 JSON 字符串标量。 */
  bodyFormat?: "json" | "raw";
  /** 响应解析模式，默认依据内容类型；bytes 始终返回 Uint8Array。 */
  responseType?: ResponseType;
  /** 默认开启认证；关闭时过滤 Cookie 和 Nonce 请求头，并禁止查询参数传入 _wpnonce。 */
  authenticated?: boolean;
  /** 覆盖单次尝试的超时毫秒数，包含响应体读取，不包含重试间的等待。 */
  timeoutMs?: number;
  /** 当前请求允许的重试次数，不包含首次请求；写入默认零次，显式开启需调用方保证重放安全。 */
  retryAttempts?: number;
  /** 当前响应体允许读取的最大字节数。 */
  maxResponseBytes?: number;
  /** 外部取消信号。 */
  signal?: AbortSignal;
  /** 包含重试等待的总时限，单位毫秒。 */ totalTimeoutMs?: number;
}
