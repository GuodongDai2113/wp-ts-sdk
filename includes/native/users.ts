import type * as M from "./models.js";
import { pagedCrud, readable } from "./core.js";
import { numeric, segment, type NativeSend, type NativeOptions } from "./transport.js";
/** 远程应用密码的公开描述，无法由列表读取明文。 */
export interface ApplicationPassword {
  /** 站点生成的应用密码编号。 */
  uuid?: string;
  /** 外部应用标识。 */
  app_id?: string;
  /** 显示名称。 */
  name?: string;
  /** 站点记录的生成时间。 */
  created?: string;
  /** 上次使用时间。 */
  last_used?: string | null;
  /** 上次访问的来源地址。 */
  last_ip?: string | null;
}
/** 仅创建响应可能包含一次性明文。 */
export interface CreatedApplicationPassword extends ApplicationPassword {
  /** 新建时返回一次，调用方负责保存。 */
  password?: string;
}
/** 校验单个应用密码的编号，禁止误用集合操作。 */
function uuid(value: string) {
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value))
    throw new TypeError("Invalid application password UUID.");
  return segment(value);
}
/** 指定站点用户或当前认证用户。 */
function userId(id: number | "me") {
  return id === "me" ? id : numeric(id);
}
/** 管理远程 WordPress 用户的授权凭据，所有操作仅通过站点接口执行。 */
function passwords(send: NativeSend, id: number | "me") {
  const base = "wp/v2/users/" + userId(id) + "/application-passwords";
  return {
    ...readable<string, ApplicationPassword>(send, base, uuid),
    /** 获取当前请求正在使用的凭据摘要。 */
    introspect: (options?: NativeOptions) =>
      send<ApplicationPassword>("GET", base + "/introspect", undefined, undefined, options),
    /** 创建应用密码并返回一次性凭据。 */
    create: (name: string, appId?: string, options?: NativeOptions) =>
      send<CreatedApplicationPassword>("POST", base, undefined, { name, app_id: appId }, options),
    /** 修改应用密码显示名。 */
    update: (key: string, name: string, options?: NativeOptions) =>
      send<ApplicationPassword>("POST", base + "/" + uuid(key), undefined, { name }, options),
    /** 撤销单个应用密码。 */
    delete: (key: string, options?: NativeOptions) =>
      send<{ deleted: true; previous: ApplicationPassword }>(
        "DELETE",
        base + "/" + uuid(key),
        undefined,
        undefined,
        options,
      ),
    /** 仅在调用方显式确认后撤销指定用户的全部应用密码。 */
    deleteAll(confirm: true, options?: NativeOptions) {
      if (confirm !== true) throw new TypeError("Explicit confirmation required.");
      return send<{ deleted: true; count: number }>("DELETE", base, undefined, undefined, options);
    },
  };
}
export function userResources(send: NativeSend) {
  return {
    /** 用户集合支持原生 me 别名。 */
    users: {
      ...pagedCrud<number | "me", M.NativeUser, M.NativeUserUpdate, M.NativeUserCreate, M.NativeUserQuery>(
        send,
        "wp/v2/users",
        userId,
      ),
      /** 删除用户时，调用方必须选择内容归属。 */
      delete: (id: number | "me", query: M.NativeUserDeletion, options?: NativeOptions) =>
        send<{ deleted: true; previous: M.NativeUser }>(
          "DELETE",
          "wp/v2/users/" + userId(id),
          query,
          undefined,
          options,
        ),
    },
    /** 为指定用户绑定远程应用密码管理方法。 */
    applicationPasswords: (id: number | "me") => passwords(send, id),
  };
}
