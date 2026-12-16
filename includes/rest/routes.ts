import type { WordPressRegistry } from "../registry/index.js";
import { WP_Post_Type } from "../registry/post-type.js";
import type { WP_Object_Type } from "../registry/object-type.js";
import type { ResourceConfig, ResourceType } from "./definitions.js";

/** 通用资源请求固定发往 wp/v2，防止自定义命名空间意外落入同名核心路由。 */
function resourceRoute(type: WP_Object_Type): string {
  if (type.rest_namespace && type.rest_namespace !== "wp/v2")
    throw new TypeError("Unsupported resource namespace: " + type.rest_namespace);
  return type.rest_base || type.name;
}

/** 实例查询只检查目标及其同路由冲突，避免无关扩展的命名空间影响内置接口。 */
interface Selection {
  /** 需要解析的资源类型。 */
  type: ResourceType;
  /** 文章类型或分类法标识。 */
  name: string;
}

/** 从原生定义推导 REST 能力，媒体和经典菜单由专用接口管理。 */
export function deriveRoutes(registry: WordPressRegistry, selection?: Selection) {
  const definitions: ResourceConfig[] = [];
  const selected =
    selection?.type === "post"
      ? registry.get_post_type_object(selection.name)
      : selection && registry.get_taxonomy(selection.name);
  if (selection && (!selected || !selected.show_in_rest)) return definitions;
  const candidates = selected ? registry.get_rest_candidates(resourceRoute(selected)) : undefined;
  const posts = candidates
    ? candidates
        .filter((type) => type instanceof WP_Post_Type && (!type.rest_namespace || type.rest_namespace === "wp/v2"))
        .map((type) => type.name)
    : registry.get_post_types();
  const taxonomies = candidates
    ? candidates
        .filter((type) => !(type instanceof WP_Post_Type) && (!type.rest_namespace || type.rest_namespace === "wp/v2"))
        .map((type) => type.name)
    : registry.get_taxonomies();
  for (const name of posts) {
    const post = registry.get_post_type_object(name);
    if (!post || (post._builtin && !["post", "page"].includes(name)) || !post.show_in_rest) continue;
    if (post.rest_namespace && post.rest_namespace !== "wp/v2") continue;
    const config: ResourceConfig = {
      /** 文章类型使用通用文章端点。 */
      type: "post",
      /** 保留站点注册的文章类型标识。 */
      wpName: name,
      /** 未指定路由段时使用注册标识。 */
      route: resourceRoute(post),
      /** 控制父级筛选与赋值。 */
      hierarchical: post.hierarchical,
      /** 核心控制器通过页面属性功能开放菜单顺序。 */
      supportsMenuOrder: name === "page" || registry.post_type_supports(name, "page-attributes"),
      /** 内置文章使用固定架构，自定义类型遵循注册的功能。 */
      supportsPostFormats: name === "post" || (name !== "page" && registry.post_type_supports(name, "post-formats")),
    };
    const fields = new Map<string, string>();
    for (const key of registry.get_object_taxonomies(name)) {
      const tax = registry.get_taxonomy(key);
      if (!tax || !tax.show_in_rest) continue;
      // 文章控制器使用分类法的字段名，独立分类法端点的命名空间不影响文章字段。
      const field = tax.rest_base || tax.name;
      if (key === "category") config.categoryField = field;
      else if (key === "post_tag") config.tagField = field;
      else fields.set(key, field);
    }
    if (fields.size) config.taxonomies = Object.fromEntries(fields);
    definitions.push(config);
  }
  for (const name of taxonomies) {
    const taxonomy = registry.get_taxonomy(name);
    if (!taxonomy || (taxonomy._builtin && !["category", "post_tag"].includes(name)) || !taxonomy.show_in_rest)
      continue;
    if (taxonomy.rest_namespace && taxonomy.rest_namespace !== "wp/v2") continue;
    definitions.push({
      /** 分类项沿用永久删除策略。 */
      type: "taxonomy",
      /** 保留原生分类法标识。 */
      wpName: name,
      /** 按分类法配置选择集合路由。 */
      route: resourceRoute(taxonomy),
      /** 仅层级分类法接受父级字段。 */
      hierarchical: taxonomy.hierarchical,
    });
  }
  return definitions;
}
