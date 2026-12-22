import { pagedSearch, readable, pagedCrud, versioned, pagedVersioned, autosaves } from "./core.js";
import type * as M from "./models.js";
import {
  numeric,
  segment,
  templateId,
  pathName,
  type NativeQuery,
  type NativeOptions,
  type NativeSend,
  type NativeBody,
  type NativeRecord,
} from "./transport.js";

/** 原生内容对象，保留原始值和经过滤的显示值。 */
export interface NativeContent extends NativeRecord {
  /** 资源标题。 */
  title?: string | { /** 编辑原文。 */ raw?: string; /** 展示内容。 */ rendered?: string };
  /** 编辑器正文。 */
  content?: string | { /** 编辑原文。 */ raw?: string; /** 展示内容。 */ rendered?: string };
  /** 作者编号。 */
  author?: number;
  /** 上级对象编号。 */
  parent?: number | string;
}
/** 注册核心内容与模板资源。 */
export function contentResources(send: NativeSend) {
  /** 模板及模板部件使用字符串主键，并提供层级回退查询。 */
  function templates<T, B extends M.NativeTemplateFields>(base: string) {
    return {
      ...versioned<string, T, B, M.NativeTemplateQuery, M.NativeCreate<B, "slug">, M.NativeTemplateRevision>(
        send,
        base,
        templateId,
      ),
      /** 按别名和模板层级查找回退结果。 */
      lookup: (query: NativeQuery & { slug: string }, options?: NativeOptions) =>
        send<T>("GET", base + "/lookup", query, undefined, options),
    };
  }
  /** 读取由标识符索引的站点定义。 */
  function definitions<T>(base: string) {
    return readable<string, T, Record<string, T>>(send, "wp/v2/" + base, segment);
  }
  return {
    /** 内置文章。 */ posts: pagedVersioned<M.NativePost, M.NativePostFields, M.NativePostQuery>(
      send,
      "wp/v2/posts",
      numeric,
    ),
    /** 独立页面。 */ pages: pagedVersioned<M.NativePage, M.NativePageFields, M.NativeContentQuery>(
      send,
      "wp/v2/pages",
      numeric,
    ),
    /** 评论和审核。 */ comments: pagedCrud<
      number,
      M.NativeComment,
      M.NativeCommentFields,
      M.NativeCommentFields,
      M.NativeCommentQuery
    >(send, "wp/v2/comments", numeric),
    /** 原生跨资源搜索。 */ search: pagedSearch<M.NativeSearchHit, M.NativeSearchQuery>(send, "wp/v2/search"),
    /** 分类目录。 */ categories: pagedCrud<
      number,
      M.NativeCategory,
      M.NativeCategoryFields,
      M.NativeCreate<M.NativeCategoryFields, "name">,
      M.NativeTermQuery
    >(send, "wp/v2/categories", numeric),
    /** 文章标签。 */ tags: pagedCrud<
      number,
      M.NativeTerm,
      M.NativeTermFields,
      M.NativeCreate<M.NativeTermFields, "name">,
      M.NativeTermQuery
    >(send, "wp/v2/tags", numeric),
    /** 同步样板分类。 */ patternCategories: pagedCrud<
      number,
      M.NativeTerm,
      M.NativeTermFields,
      M.NativeCreate<M.NativeTermFields, "name">,
      M.NativeTermQuery
    >(send, "wp/v2/wp_pattern_category", numeric),
    /** 经典菜单。 */ menus: pagedCrud<
      number,
      M.NativeMenu,
      M.NativeMenuFields,
      M.NativeCreate<M.NativeMenuFields, "name">,
      M.NativeTermQuery
    >(send, "wp/v2/menus", numeric),
    /** 经典菜单项。 */ menuItems: {
      ...pagedCrud<number, M.NativeMenuItem, M.NativeMenuItemFields, M.NativeMenuItemFields, M.NativeMenuItemQuery>(
        send,
        "wp/v2/menu-items",
        numeric,
      ),
      autosaves: autosaves<number, M.NativeMenuItemFields>(send, "wp/v2/menu-items", numeric),
    },
    /** 已注册的菜单位置。 */ menuLocations: definitions<M.NativeMenuLocation>("menu-locations"),
    /** 文章类型。 */ types: definitions<M.NativePostType>("types"),
    /** 分类法。 */ taxonomies: definitions<M.NativeTaxonomy>("taxonomies"),
    /** 文章状态。 */ statuses: definitions<M.NativeStatus>("statuses"),
    /** 同步样板。 */ blocks: pagedVersioned<M.NativeBlock, M.NativeBlockFields, M.NativeBlockQuery>(
      send,
      "wp/v2/blocks",
      numeric,
    ),
    /** 区块导航。 */ navigation: pagedVersioned<M.NativeNavigation, M.NativeNavigationFields, M.NativeContentQuery>(
      send,
      "wp/v2/navigation",
      numeric,
    ),
    /** 主题模板。 */ templates: templates<M.NativeTemplate, M.NativeTemplateFields>("wp/v2/templates"),
    /** 模板部件。 */ templateParts: templates<M.NativeTemplatePart, M.NativeTemplatePartFields>(
      "wp/v2/template-parts",
    ),
    /** 按站点公开的原生路由操作自定义文章类型。 */
    postType: <T = NativeContent, B extends object = NativeBody>(base: string, namespace = "wp/v2") =>
      pagedVersioned<T, B>(send, pathName(namespace) + "/" + pathName(base), numeric),
    /** 按站点公开的原生路由操作分类项。 */
    terms: <T = M.NativeTerm, B extends object = NativeBody>(base: string, namespace = "wp/v2") =>
      pagedCrud<number, T, B>(send, pathName(namespace) + "/" + pathName(base), numeric),
  };
}
