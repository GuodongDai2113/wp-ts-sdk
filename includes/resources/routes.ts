import type { ResourceConfig, ResourceSource } from "../controllers/index.js";

import type { WordPressRegistry } from "../registry/index.js";
import { PostType } from "../registry/post-type.js";

import { definitions } from "./definitions.js";

import { routeCandidates } from "../registry/route-index.js";
import { postCapabilities, termCapabilities } from "./capabilities.js";

/** 从当前可见的分类法生成文章读写共用的字段映射。 */
export function postTaxonomies(registry: WordPressRegistry, name: string) {
  const hierarchicalTaxonomies: string[] = [];
  const fields = new Map<string, string>();
  for (const key of registry.getObjectTaxonomies(name)) {
    const tax = registry.getTaxonomy(key);
    if (!tax || !tax.showInRest) continue;
    // 文章控制器使用分类法的字段名，独立分类法端点的命名空间不影响文章字段。
    const field = tax.restBase || tax.slug;
    fields.set(key, field);
    if (tax.hierarchical) hierarchicalTaxonomies.push(key);
  }
  return { taxonomies: Object.fromEntries(fields), hierarchicalTaxonomies };
}

/** 专用控制器的核心路径，避免自动发现或自定义注册劫持同名集合。 */
export const dedicatedRoutes = [
  ...Object.values(definitions).map((item) => item.route),
  "comments",
  "search",
  "blocks",
  "navigation",
  "templates",
  "template-parts",
  "global-styles",
  "wp_pattern_category",
  "font-families",
  "font-collections",
  "block-types",
  "block-patterns",
  "block-renderer",
  "block-directory",
  "pattern-directory",
  "sidebars",
  "widgets",
  "widget-types",
  "icons",
  "icon-collections",
  "entity-actions",
  "entity-fields",
  "view-config",
];

/** 按注册表动态生成通用文章和分类项接口，专用端点拥有独立配置。 */
export function resourceSource(registry: WordPressRegistry): ResourceSource {
  return {
    /** 占用核心命名空间的专用端点和保留路由。 */
    reserved: dedicatedRoutes,
    /** 查询单个标识时只处理同路由的候选资源。 */
    routes(selection) {
      const configs: ResourceConfig[] = [];
      const selected =
        selection?.type === "post"
          ? registry.getPostType(selection.slug)
          : selection && registry.getTaxonomy(selection.slug);
      if (selection && (!selected || !selected.showInRest)) return configs;
      const candidates = selected ? routeCandidates(registry, selected) : undefined;
      const posts = candidates
        ? candidates.filter((type) => type instanceof PostType).map((type) => type.slug)
        : registry.getPostTypes();
      const taxonomies = candidates
        ? candidates.filter((type) => !(type instanceof PostType)).map((type) => type.slug)
        : registry.getTaxonomies();
      for (const name of posts) {
        const post = registry.getPostType(name);
        if (!post || (post.builtIn && !["post", "page"].includes(name)) || !post.showInRest) continue;

        const config: ResourceConfig = {
          /** 文章类型使用通用文章端点。 */
          type: "post",
          /** 当前文章类型公开的分类字段。 */
          ...postTaxonomies(registry, name),
          /** 保留站点注册的文章类型标识。 */
          slug: name,
          /** 未指定路由段时使用注册标识。 */
          route: post.restBase || post.slug,
          /** 以注册的命名空间定位集合。 */
          namespace: post.restNamespace || "wp/v2",

          /** 允许标准内容读写。 */
          methods: ["GET", "POST", "DELETE"],
          /** 当前文章类型的实际能力。 */
          capabilities: postCapabilities(registry, name, post.hierarchical),
        };
        configs.push(config);
      }
      for (const name of taxonomies) {
        const taxonomy = registry.getTaxonomy(name);
        if (!taxonomy || (taxonomy.builtIn && !["category", "post_tag"].includes(name)) || !taxonomy.showInRest)
          continue;

        configs.push({
          /** 分类项沿用永久删除策略。 */
          type: "taxonomy",
          /** 保留原生分类法标识。 */
          slug: name,
          /** 按分类法配置选择集合路由。 */
          route: taxonomy.restBase || taxonomy.slug,
          /** 以注册的命名空间定位集合。 */
          namespace: taxonomy.restNamespace || "wp/v2",
          /** 分类项支持标准集合和单条操作。 */
          methods: ["GET", "POST", "DELETE"],
          /** 层级分类项使用页码分页，所有分类项仅允许永久删除。 */
          capabilities: termCapabilities(taxonomy.hierarchical),
        });
      }
      return configs;
    },
  };
}
