import { userResources } from "./users.js";
export type { ApplicationPassword, CreatedApplicationPassword } from "./users.js";
import { pagination } from "./collection.js";
import type { WordPressBatchRequestBody, WordPressBatchResponseBody } from "../../client/contracts/batch.js";
import type * as M from "./models.js";
import { pagedReadable, pagedCrud, crud, readable, writer } from "./core.js";
import {
  numeric,
  pathName,
  segment,
  qualified,
  type NativeValue,
  type NativeRecord,
  type NativeQuery,
  type NativeSend,
  type NativeOptions,
} from "./transport.js";

/** 客户端处理后的图片尺寸回执，直接作为 finalize 的 sub_sizes 元素传回。 */
export interface MediaSubSize extends NativeRecord {
  /** 一个文件可同时对应多个站点尺寸名。 */
  image_size: string | string[];
  /** 服务端分配的文件名。 */
  file?: string;
  /** 图片宽度，单位为像素。 */
  width?: number;
  /** 图片高度，单位为像素。 */
  height?: number;
  mime_type?: string;
  /** 文件字节数。 */
  filesize?: number;
}
/** 站点健康检查的原生测试标识。 */
export type HealthTest =
  | "background-updates"
  | "loopback-requests"
  | "https-status"
  | "dotorg-communication"
  | "authorization-header"
  | "page-cache";
/** 创建媒体、站点配置与系统命名空间接口。 */
export function siteResources(send: NativeSend) {
  const media = "wp/v2/media";
  const abilities = "wp-abilities/v1/abilities";
  return {
    ...userResources(send) /** 媒体库和可选客户端图像处理流程。 */,
    media: {
      ...pagedCrud<number, M.NativeMedia, M.NativeMediaFields, M.NativeMediaCreate, M.NativeMediaQuery>(
        send,
        media,
        numeric,
      ),
      /** 请求服务器编辑图片。 */ edit: (id: number, body: M.NativeImageEdit, options?: NativeOptions) =>
        writer<M.NativeMedia>(send, media + "/" + numeric(id) + "/edit")(body, undefined, options),
      /** 补齐缺少的图片尺寸。 */ postProcess: (id: number, options?: NativeOptions) =>
        send<M.NativeMedia>(
          "POST",
          media + "/" + numeric(id) + "/post-process",
          undefined,
          { action: "create-image-subsizes" },
          options,
        ),
      /** 上传已处理的派生图片，表单需包含 file 和 image_size。 */
      sideload: (id: number, body: FormData, options?: NativeOptions) =>
        writer<MediaSubSize>(send, media + "/" + numeric(id) + "/sideload")(body, undefined, options),
      /** 提交派生图片的元数据并完成媒体处理。 */
      finalize: (id: number, subSizes: readonly MediaSubSize[] = [], options?: NativeOptions) =>
        send<M.NativeMedia>(
          "POST",
          media + "/" + numeric(id) + "/finalize",
          undefined,
          { sub_sizes: subSizes },
          options,
        ),
    },
    /** 允许站点扩展设置项。 */
    settings: {
      /** 读取设置。 */ get: (query?: NativeQuery, options?: NativeOptions) =>
        send<M.NativeSettings>("GET", "wp/v2/settings", query, undefined, options),
      /** 更新指定的设置字段。 */ update: writer<M.NativeSettings, M.NativeSettingsFields & M.NativeObject>(
        send,
        "wp/v2/settings",
      ),
    },
    /** 插件安装及启停，标识可包含目录。 */ plugins: crud<
      string,
      M.NativePlugin,
      M.NativePluginUpdate,
      M.NativeCreate<M.NativePluginFields, "slug">,
      M.NativePluginQuery
    >(send, "wp/v2/plugins", pathName),
    /** 只读主题信息。 */ themes: readable<string, M.NativeTheme, M.NativeTheme[], M.NativeThemeQuery>(
      send,
      "wp/v2/themes",
      pathName,
    ),
    /** 核心健康检测和目录占用。 */
    health: {
      /** 执行单个站点健康测试。 */ test: (name: HealthTest, options?: NativeOptions) =>
        send<M.NativeHealthResult>("GET", "wp-site-health/v1/tests/" + segment(name), undefined, undefined, options),
      /** 获取站点目录大小。 */ directorySizes: (options?: NativeOptions) =>
        send<M.NativeDirectorySizes>("GET", "wp-site-health/v1/directory-sizes", undefined, undefined, options),
    },
    /** 请求站点提供或代理的嵌入数据。 */
    oembed: {
      /** 获取站内内容的嵌入描述。 */ embed: (url: string, query?: NativeQuery, options?: NativeOptions) =>
        send<M.NativeEmbed>("GET", "oembed/1.0/embed", { ...query, url }, undefined, options),
      /** 以站点权限请求外部嵌入描述。 */ proxy: (url: string, query?: NativeQuery, options?: NativeOptions) =>
        send<M.NativeEmbed>("GET", "oembed/1.0/proxy", { ...query, url }, undefined, options),
    },
    /** 站点向 REST 开放的能力分类。 */ abilityCategories: pagedReadable<M.NativeAbilityCategory>(
      send,
      "wp-abilities/v1/categories",
      segment,
    ),
    /** 已注册且公开的站点能力。 */
    abilities: {
      ...pagination<M.NativeAbility>(send, abilities),
      ...readable<string, M.NativeAbility>(send, abilities, qualified),
      /** 根据能力声明选用读取、写入或删除方法，读取及删除的输入通过查询参数发送。 */
      run<T = unknown>(name: string, method: "GET" | "POST" | "DELETE", input?: NativeValue, options?: NativeOptions) {
        if (!["GET", "POST", "DELETE"].includes(method)) throw new TypeError("Invalid ability method.");
        return send<T>(
          method,
          abilities + "/" + qualified(name) + "/run",
          method === "POST" ? undefined : { input },
          method === "POST" ? { input } : undefined,
          options,
        );
      },
    },
    /** 按原始批处理协议提交，逐项状态由调用方判断。 */
    batch: (body: WordPressBatchRequestBody, query?: NativeQuery, options?: NativeOptions) =>
      send<WordPressBatchResponseBody>("POST", "batch/v1", query, { ...body }, options),
  };
}
