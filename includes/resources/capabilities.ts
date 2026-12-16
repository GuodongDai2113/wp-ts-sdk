import type { WordPressRegistry } from "../registry/index.js";
import type { ResourceCapabilities } from "../controllers/index.js";

/** 根据文章类型支持的功能和核心控制器规则声明接口能力。 */
export function postCapabilities(
  registry: WordPressRegistry,
  slug: string,
  hierarchical: boolean,
): ResourceCapabilities {
  return {
    hierarchical,
    /** 层级页面和声明页面属性的自定义类型支持排序。 */
    menuOrder: slug === "page" || registry.postTypeSupports(slug, "page-attributes"),
    /** 普通文章或开放文章形式的自定义类型接受 format。 */
    postFormats: slug === "post" || (slug !== "page" && registry.postTypeSupports(slug, "post-formats")),
    /** 仅普通文章支持置顶。 */
    sticky: slug === "post",
    /** 优先请求回收，失败后不升级为永久删除。 */
    trash: true,
    /** 文章集合可以直接指定偏移量。 */
    offset: true,
  };
}

/** 分类项只能永久删除，层级分类项通过页码模拟偏移量。 */
export function termCapabilities(hierarchical: boolean): ResourceCapabilities {
  return {
    hierarchical,
    /** 层级分类法不直接发送偏移量。 */
    offset: !hierarchical,
    /** 分类项没有回收站。 */
    trash: false,
    /** 分类项不能置顶。 */
    sticky: false,
    /** 分类项不支持文章形式。 */
    postFormats: false,
    /** 分类项没有菜单排序。 */
    menuOrder: false,
  };
}
