import { mergeHeaders } from "./headers.js";

/** WordPress Basic Authentication 配置。 */
export interface BasicAuthenticationConfig {
  /** WordPress 用户名。 */
  username: string;
  /** WordPress 应用密码。 */
  applicationPassword: string;
}

/** Bearer Token 认证配置。 */
export interface BearerAuthenticationConfig {
  /** Bearer 访问令牌。 */
  bearerToken: string;
}

/** 复用已有的 WordPress 登录会话，不负责登录或持久化 Cookie。 */
export interface CookieAuthenticationConfig {
  /** 由宿主提供的站点登录 Cookie 请求头。 */
  cookie: string;
  /** 与当前会话配对的 wp_rest 随机数。 */
  nonce: string;
}

/** 通信客户端支持的认证配置。 */
export type AuthenticationConfig = BasicAuthenticationConfig | BearerAuthenticationConfig | CookieAuthenticationConfig;

/** 根据认证配置生成授权头或会话请求头。 */
export function createAuthenticationHeaders(authentication?: AuthenticationConfig): Readonly<Record<string, string>> {
  if (!authentication) return Object.freeze({});

  if ("cookie" in authentication) {
    if (!authentication.cookie.trim() || !authentication.nonce.trim())
      throw new TypeError("Cookie and REST nonce are required.");
    return Object.freeze({ Cookie: authentication.cookie, "X-WP-Nonce": authentication.nonce });
  }
  if ("bearerToken" in authentication) {
    if (!authentication.bearerToken.trim()) throw new TypeError("Bearer token must not be empty.");
    return Object.freeze({
      Authorization: `Bearer ${authentication.bearerToken}`,
    });
  }

  if (!authentication.username.trim() || !authentication.applicationPassword.trim()) {
    throw new TypeError("WordPress username and application password must not be empty.");
  }
  const credentials = Buffer.from(`${authentication.username}:${authentication.applicationPassword}`, "utf8").toString(
    "base64",
  );
  return Object.freeze({ Authorization: `Basic ${credentials}` });
}

/** 将认证头合并到请求头，并拒绝调用方自行覆盖 Authorization。 */
export function applyAuthentication(
  headers: Readonly<Record<string, string>>,
  authentication?: AuthenticationConfig,
): Readonly<Record<string, string>> {
  if (Object.keys(headers).some((name) => name.toLowerCase() === "authorization")) {
    throw new TypeError("Authorization header must be managed by the authentication layer.");
  }
  return mergeHeaders(headers, createAuthenticationHeaders(authentication));
}
