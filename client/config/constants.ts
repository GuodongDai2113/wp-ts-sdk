/** 默认请求超时时间，单位为毫秒。 */
export const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;

/** 默认响应体最大字节数。 */
export const DEFAULT_MAX_RESPONSE_BYTES = 25 * 1024 * 1024;

/** 默认重试次数，不包含首次请求。 */
export const DEFAULT_RETRY_ATTEMPTS = 2;

/** 默认重试基础延迟，单位为毫秒。 */
export const DEFAULT_RETRY_DELAY_MS = 300;

/** WordPress REST API 的默认根路径。 */
export const DEFAULT_API_ROOT = "/wp-json";

/** WordPress 默认允许单批执行的最大请求数，可由服务端过滤器调整。 */
export const DEFAULT_BATCH_SIZE = 25;

/** Node.js 定时器支持的最大毫秒数。 */
export const MAX_TIMER_MS = 2_147_483_647;

/** 自动重试最多等待一分钟，服务端要求更长等待时停止重试。 */
export const MAX_BACKOFF_MS = 60_000;
