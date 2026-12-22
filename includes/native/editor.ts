import { pagination } from "./collection.js";
import type * as M from "./models.js";
import { pagedSearch, pagedReadable, collection, crud, editable, history, readable, writer } from "./core.js";
import {
  numeric,
  segment,
  qualified,
  pathName,
  type NativeQuery,
  type NativeOptions,
  type NativeSend,
  type NativeRecord,
  type NativeBody,
} from "./transport.js";

/** 实体字段与操作由不同端点提供。 */
export type EntityDefinition = M.NativeEntityActions | M.NativeEntityFields;
/** 区块渲染接口返回的 HTML。 */
export interface RenderedBlock {
  /** 服务端渲染后的标记。 */
  rendered: string;
}
/** 字体设置在响应中是对象，在 WordPress 的写入协议中必须是 JSON 字符串。 */
function encodeFontSettings(body: NativeBody, key: "font_family_settings" | "font_face_settings") {
  if (body instanceof FormData || typeof body[key] !== "object" || body[key] === null) return body;
  return { ...body, [key]: JSON.stringify(body[key]) };
}
/** 创建区块编辑器、经典小工具和全站编辑接口。 */
export function editorResources(send: NativeSend) {
  /** 绑定已注册的区块类型或图标集合。 */
  function namespaced<T = NativeRecord>(base: string) {
    return {
      ...readable<string, T>(send, base, qualified),
      /** 仅列出一个命名空间中的项目。 */
      inNamespace: (name: string, query?: NativeQuery, options?: NativeOptions) =>
        collection<T[]>(send, base + "/" + segment(name)).list(query, options),
    };
  }
  const families = crud<number, M.NativeFontFamily, NativeBody, NativeBody, M.NativeFontFamilyQuery>(
    send,
    "wp/v2/font-families",
    numeric,
  );
  const global = "wp/v2/global-styles";
  const types = "wp/v2/widget-types";
  return {
    /** 已注册的区块类型。 */ blockTypes: namespaced<M.NativeBlockType>("wp/v2/block-types"),
    /** 动态区块支持用查询参数或 JSON 请求体渲染。 */
    renderBlock(
      name: string,
      input: M.NativeRenderQuery = {},
      method: "POST" | "GET" = "POST",
      options?: NativeOptions,
    ) {
      if (method !== "GET" && method !== "POST") throw new TypeError("Invalid block rendering method.");
      // 核心控制器默认使用 view，但渲染结果的架构仅接受 edit。
      const params: NativeQuery = { ...input, context: input.context ?? "edit" };
      return send<RenderedBlock>(
        method,
        "wp/v2/block-renderer/" + qualified(name),
        method === "GET" ? params : undefined,
        method === "POST" ? params : undefined,
        options,
      );
    },
    /** 官方区块目录。 */ searchBlocks: Object.assign(
      (query: NativeQuery & { term: string }, options?: NativeOptions) =>
        send<M.NativeDirectoryBlock[]>("GET", "wp/v2/block-directory/search", query, undefined, options),
      pagination<M.NativeDirectoryBlock, NativeQuery & { term: string }>(send, "wp/v2/block-directory/search"),
    ),
    /** 站点已注册样板。 */ patterns: collection<M.NativePattern[]>(send, "wp/v2/block-patterns/patterns").list,
    /** 已注册的样板分类。 */ registeredPatternCategories: collection<M.NativePatternCategory[]>(
      send,
      "wp/v2/block-patterns/categories",
    ).list,
    /** 官方样板目录。 */ searchPatterns: pagedSearch<M.NativeDirectoryPattern>(
      send,
      "wp/v2/pattern-directory/patterns",
    ),
    /** 读取默认导航。 */ navigationFallback: (options?: NativeOptions) =>
      send<{ id: number }>("GET", "wp-block-editor/v1/navigation-fallback", undefined, undefined, options),
    /** 获取编辑器链接预览信息。 */ urlDetails: (url: string, options?: NativeOptions) =>
      send<M.NativeUrlDetails>("GET", "wp-block-editor/v1/url-details", { url }, undefined, options),
    /** 导出当前主题的压缩包，保留响应大小限制。 */
    exportSite: (options?: NativeOptions) =>
      send<Uint8Array>("GET", "wp-block-editor/v1/export", undefined, undefined, options, "bytes"),
    /** 主题默认样式、样式变体和用户自定义样式。 */
    globalStyles: {
      /** 读取主题样式。 */ theme: (stylesheet: string, query?: NativeQuery, options?: NativeOptions) =>
        send<M.NativeGlobalStyles>("GET", global + "/themes/" + pathName(stylesheet), query, undefined, options),
      /** 读取主题可供选择的样式变体。 */ variations: (
        stylesheet: string,
        query?: NativeQuery,
        options?: NativeOptions,
      ) =>
        collection<M.NativeGlobalStyles[]>(send, global + "/themes/" + pathName(stylesheet) + "/variations").list(
          query,
          options,
        ),
      /** 根据记录编号读取样式。 */ get: (id: number, query?: NativeQuery, options?: NativeOptions) =>
        send<M.NativeGlobalStyles>("GET", global + "/" + numeric(id), query, undefined, options),
      /** 更新当前主题的用户样式。 */ update: (
        id: number,
        body: M.NativeGlobalStylesFields,
        query?: NativeQuery,
        options?: NativeOptions,
      ) => writer<M.NativeGlobalStyles>(send, global + "/" + numeric(id))(body, query, options),
      /** 全局样式修订只读。 */ revisions: (id: number) =>
        history<M.NativeStyleRevision>(send, global + "/" + numeric(id)),
    },
    /** 字体来源集合。 */ fontCollections: pagedReadable<M.NativeFontCollection>(
      send,
      "wp/v2/font-collections",
      pathName,
    ),
    /** 字体家族。 */ fontFamilies: {
      ...families,
      ...pagination<M.NativeFontFamily, M.NativeFontFamilyQuery>(send, "wp/v2/font-families"),
      create: (body: M.NativeFontFamilyFields | FormData, query?: NativeQuery, options?: NativeOptions) =>
        families.create(encodeFontSettings(body, "font_family_settings"), query, options),
      update: (id: number, body: M.NativeFontFamilyFields | FormData, query?: NativeQuery, options?: NativeOptions) =>
        families.update(id, encodeFontSettings(body, "font_family_settings"), query, options),
    },
    /** 家族下的字体文件，上传时传入包含设置和文件的原生表单。 */
    fontFaces(family: number) {
      const base = "wp/v2/font-families/" + numeric(family) + "/font-faces";
      return {
        ...pagination<M.NativeFontFace>(send, base),
        ...readable<number, M.NativeFontFace>(send, base, numeric),
        /** 为当前家族安装字体。 */ create: (
          body: M.NativeFontFaceFields | FormData,
          query?: NativeQuery,
          options?: NativeOptions,
        ) => writer<M.NativeFontFace>(send, base)(encodeFontSettings(body, "font_face_settings"), query, options),
        /** 删除指定字体文件。 */ delete: (id: number, query: NativeQuery, options?: NativeOptions) =>
          send<M.NativeDeletion<M.NativeFontFace>>("DELETE", base + "/" + numeric(id), query, undefined, options),
      };
    },
    /** 小工具侧边栏。 */ sidebars: editable<string, M.NativeSidebar, M.NativeSidebarFields>(
      send,
      "wp/v2/sidebars",
      segment,
    ),
    /** 小工具实例。 */ widgets: crud<
      string,
      M.NativeWidget,
      M.NativeWidgetFields,
      M.NativeCreate<M.NativeWidgetFields, "sidebar">,
      M.NativeWidgetQuery
    >(send, "wp/v2/widgets", segment),
    /** 已注册的小工具类型。 */
    widgetTypes: {
      ...readable<string, M.NativeWidgetType>(send, types, segment),
      /** 编码小工具设置。 */ encode: (id: string, body: NativeBody, options?: NativeOptions) =>
        writer<M.NativeWidgetEncoding>(send, types + "/" + segment(id) + "/encode")(body, undefined, options),
      /** 渲染小工具配置表单。 */ render: (id: string, body: NativeBody, options?: NativeOptions) =>
        writer<M.NativeWidgetPreview>(send, types + "/" + segment(id) + "/render")(body, undefined, options),
    },
    /** 图标。 */ icons: {
      ...namespaced<M.NativeIcon>("wp/v2/icons"),
      ...pagination<M.NativeIcon>(send, "wp/v2/icons"),
    },
    /** 图标集合。 */ iconCollections: pagedReadable<M.NativeIconCollection>(send, "wp/v2/icon-collections", segment),
    /** 编辑器数据视图配置。 */ viewConfig: (query: M.NativeEntityQuery, options?: NativeOptions) =>
      send<M.NativeViewConfig>("GET", "wp/v2/view-config", query, undefined, options),
    /** 实体可执行操作。 */ entityActions: (query: M.NativeEntityQuery, options?: NativeOptions) =>
      send<M.NativeEntityActions>("GET", "wp/v2/entity-actions", query, undefined, options),
    /** 实体公开字段。 */ entityFields: (query: M.NativeEntityQuery, options?: NativeOptions) =>
      send<M.NativeEntityFields>("GET", "wp/v2/entity-fields", query, undefined, options),
  };
}
