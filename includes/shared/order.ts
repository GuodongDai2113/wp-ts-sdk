/** WordPress 原生文章集合可选的排序字段，层级文章类型可按菜单顺序排序。 */
export const postOrderFields = [
  "author",
  "date",
  "id",
  "include",
  "modified",
  "parent",
  "relevance",
  "slug",
  "includeSlugs",
  "title",
  "menuOrder",
] as const;

/** 分类项集合允许的原生排序字段。 */
export const termOrderFields = [
  "id",
  "include",
  "name",
  "slug",
  "includeSlugs",
  "termGroup",
  "description",
  "count",
] as const;
