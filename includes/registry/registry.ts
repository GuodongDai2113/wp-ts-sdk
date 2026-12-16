import { createRouteIndex, bindRouteIndex } from "./route-index.js";
import type { ObjectType } from "./object-type.js";
import { PostType, type PostTypeOptions } from "./post-type.js";
import { Taxonomy, type TaxonomyOptions } from "./taxonomy.js";

/** 建立独立的核心注册表，供不同扩展或站点隔离同名定义。 */
export function createWordPressRegistry(captureVisibility?: () => () => boolean) {
  /** 保存当前注册表内的文章类型对象。 */
  const posts = new Map<string, PostType>();
  /** 保存当前注册表内的分类法对象，关联关系以 types 为准。 */
  const taxonomies = new Map<string, Taxonomy>();

  /** 调用方可在类型注册时提供动态可见性判断，默认所有定义均可见。 */
  const checks = new WeakMap<ObjectType, () => boolean>();
  /** 所有查询入口应用相同的可见性规则。 */
  function visible(type: ObjectType) {
    return checks.get(type)?.() ?? true;
  }

  const index = createRouteIndex();
  /** 绑定扩展可见性，并跟踪资源路由的动态变化。 */
  function indexType(type: ObjectType) {
    if (captureVisibility && !type.builtIn) checks.set(type, captureVisibility());
    index.indexType(type);
  }
  /** 按核心文章类型标识规则规范名称，禁止覆盖当前注册表内的定义。 */
  function registerPostType(identifier: string, args: PostTypeOptions = {}): PostType {
    const slug = identifier.toLowerCase().replace(/[^a-z0-9_-]/g, "");
    if (!slug || slug === "0" || slug.length > 20) throw new TypeError("Invalid post type: " + identifier);
    if (posts.has(slug)) throw new Error("Post type already registered: " + slug);
    const type = new PostType(slug, args);
    indexType(type);
    posts.set(slug, type);
    for (const taxonomy of type.taxonomies) registerTaxonomyForObjectType(taxonomy, slug);
    return type;
  }

  /** 按核心长度限制注册分类法，并合并此前由文章类型声明的关联。 */
  function registerTaxonomy(taxonomy: string, types: string | string[], args: TaxonomyOptions = {}): Taxonomy {
    if (!/^[a-z0-9_-]{1,32}$/.test(taxonomy) || taxonomy === "0") throw new TypeError("Invalid taxonomy: " + taxonomy);
    if (taxonomies.has(taxonomy)) throw new Error("Taxonomy already registered: " + taxonomy);
    const type = new Taxonomy(taxonomy, types, args);
    indexType(type);
    taxonomies.set(taxonomy, type);
    for (const post of posts.values())
      if (post.taxonomies.includes(taxonomy)) registerTaxonomyForObjectType(taxonomy, post.slug);
    return type;
  }

  /** 将已注册的分类法关联到文章类型，重复关联不会产生重复项。 */
  function registerTaxonomyForObjectType(taxonomy: string, postType: string): boolean {
    const type = taxonomies.get(taxonomy);
    if (!type || !posts.has(postType)) return false;
    if (!type.types.includes(postType)) type.types.push(postType);
    return true;
  }

  /** 获取文章类型对象，未注册或不可见时返回 undefined。 */
  function getPostType(slug: string): PostType | undefined {
    const type = posts.get(slug);
    return type && visible(type) ? type : undefined;
  }
  /** 获取分类法对象，未注册或不可见时返回 undefined。 */
  function getTaxonomy(slug: string): Taxonomy | undefined {
    const type = taxonomies.get(slug);
    return type && visible(type) ? type : undefined;
  }
  /** 判断文章类型是否已经注册。 */
  function postTypeExists(slug: string): boolean {
    return !!getPostType(slug);
  }
  /** 判断分类法是否已经注册。 */
  function taxonomyExists(slug: string): boolean {
    return !!getTaxonomy(slug);
  }
  /** 按注册顺序列出所有文章类型标识。 */
  function getPostTypes(): string[] {
    return [...posts.keys()].filter(postTypeExists);
  }
  /** 按注册顺序列出所有分类法标识。 */
  function getTaxonomies(): string[] {
    return [...taxonomies.keys()].filter(taxonomyExists);
  }
  /** 返回关联指定对象类型的分类法标识。 */
  function getObjectTaxonomies(postType: string): string[] {
    if (posts.has(postType) && !postTypeExists(postType)) return [];
    // 与核心 getObjectTaxonomies 一致，以注册顺序和当前关联为准，避免可变数组与反向索引不一致。
    return [...taxonomies.values()]
      .filter((type) => visible(type) && type.types.includes(postType))
      .map((type) => type.slug);
  }
  /** 判断编辑功能是否可用，处理核心默认功能和编辑器隐含的自动保存支持。 */
  function postTypeSupports(slug: string, feature: string): boolean {
    const supports = getPostType(slug)?.supports;
    if (!supports) return false;
    if (!Object.keys(supports).length) return ["title", "editor", "autosave"].includes(feature);
    const enabled = Array.isArray(supports)
      ? supports.includes(feature)
      : Object.hasOwn(supports, feature) && supports[feature] !== false;
    return enabled || (feature === "autosave" && postTypeSupports(slug, "editor"));
  }

  // 内置类型用于解析关联，媒体与经典菜单仍由专用服务处理。
  registerPostType("post", {
    builtIn: true,
    showInRest: true,
    restBase: "posts",
    supports: [
      "title",
      "editor",
      "author",
      "thumbnail",
      "excerpt",
      "trackbacks",
      "custom-fields",
      "comments",
      "revisions",
      "post-formats",
    ],
  });
  registerPostType("page", {
    builtIn: true,
    hierarchical: true,
    showInRest: true,
    restBase: "pages",
    supports: ["title", "editor", "author", "thumbnail", "page-attributes", "custom-fields", "comments", "revisions"],
  });
  registerPostType("attachment", {
    builtIn: true,
    showInRest: true,
    restBase: "media",
    supports: ["title", "author", "comments"],
  });
  registerPostType("nav_menu_item", {
    builtIn: true,
    showInRest: true,
    restBase: "menu-items",
  });
  registerTaxonomy("category", "post", {
    builtIn: true,
    hierarchical: true,
    showInRest: true,
    restBase: "categories",
  });
  registerTaxonomy("post_tag", "post", { builtIn: true, showInRest: true, restBase: "tags" });
  registerTaxonomy("nav_menu", "nav_menu_item", {
    builtIn: true,
    showInRest: true,
    restBase: "menus",
  });

  const registry = {
    registerPostType,
    registerTaxonomy,
    registerTaxonomyForObjectType,
    getPostType,
    getTaxonomy,
    postTypeExists,
    taxonomyExists,
    getPostTypes,
    getTaxonomies,
    getObjectTaxonomies,
    postTypeSupports,
  };
  bindRouteIndex(registry, index);
  return registry;
}

/** 描述可传入资源适配层的独立注册表。 */
export type WordPressRegistry = ReturnType<typeof createWordPressRegistry>;
