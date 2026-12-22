import type { ControllerDefinition } from "../controllers/index.js";
import { fieldCodec } from "../controllers/internal.js";

import { isObject } from "../shared/objects.js";
import { assertPositiveId } from "../shared/validation.js";

/** 文章类型和分类法的路由字段。 */
const typeFields = { /** 集合路径。 */ restBase: "rest_base", /** 命名空间。 */ restNamespace: "rest_namespace" };
/** 图片尺寸中仅转换核心的文件地址和类型，保留站点注册的尺寸名称。 */
const sizeCodec = fieldCodec({ /** 图片地址。 */ sourceUrl: "source_url", /** 图片类型。 */ mimeType: "mime_type" });

/** 为各专用资源定义实际开放的方法及字段，路由冲突检测也使用此清单。 */
export const definitions = {
  /** 用户资料、筛选条件和排序值使用不同的 REST 字段映射。 */
  users: {
    route: "users",
    methods: ["GET", "POST", "DELETE"],
    fields: {
      firstName: "first_name",
      lastName: "last_name",
      registeredDate: "registered_date",
      avatarUrls: "avatar_urls",
      extraCapabilities: "extra_capabilities",
    },
    /** 筛选参数使用 REST 查询键，不能直接复用用户资料映射。 */
    queryFields: { hasPublishedPosts: "has_published_posts", searchColumns: "search_columns" },
    /** 这里只转换 orderby 的值，保留 SDK 的驼峰命名接口。 */
    orderFields: { registeredDate: "registered_date", includeSlugs: "include_slugs" },
    /** 即使站点扩展意外回传密码，也不能将其暴露给用户读取接口。 */
    decode(row) {
      assertPositiveId(row.id, "User id");
      delete row.password;
      return row;
    },
  },
  /** 站点设置接口。 */
  settings: {
    /** 集合路径。 */ route: "settings",
    /** 允许的请求方法。 */ methods: ["GET", "POST"],
    /** 资源字段映射。 */ fields: {
      /** 日期格式。 */ dateFormat: "date_format",
      /** 时间格式。 */ timeFormat: "time_format",
      /** 每周起始日。 */ startOfWeek: "start_of_week",
      /** 启用表情。 */ useSmilies: "use_smilies",
      /** 默认分类。 */ defaultCategory: "default_category",
      /** 默认文章形式。 */ defaultPostFormat: "default_post_format",
      /** 每页文章数量。 */ postsPerPage: "posts_per_page",
      /** 首页显示内容。 */ showOnFront: "show_on_front",
      /** 首页编号。 */ pageOnFront: "page_on_front",
      /** 文章页编号。 */ pageForPosts: "page_for_posts",
      /** 隐私政策页编号。 */ pageForPrivacyPolicy: "page_for_privacy_policy",
      /** 默认通告状态。 */ defaultPingStatus: "default_ping_status",
      /** 默认评论状态。 */ defaultCommentStatus: "default_comment_status",
      /** 站点图标。 */ siteIcon: "site_icon",
      /** 站点标志。 */ siteLogo: "site_logo",
    },
  },
  /** 文章类型接口。 */
  types: {
    /** 集合路径。 */ route: "types",
    /** 允许的请求方法。 */ methods: ["GET"],
    /** 远程注册信息。 */ fields: typeFields,
  },
  /** 分类法接口。 */
  taxonomies: {
    /** 集合路径。 */ route: "taxonomies",
    /** 允许的请求方法。 */ methods: ["GET"],
    /** 远程注册信息。 */ fields: typeFields,
  },
  /** 文章状态接口。 */
  statuses: { /** 集合路径。 */ route: "statuses", /** 允许的请求方法。 */ methods: ["GET"] },
  /** 经典导航菜单接口。 */
  menus: {
    /** 集合路径。 */ route: "menus",
    /** 允许的请求方法。 */ methods: ["GET", "POST", "DELETE"],
    /** 资源字段映射。 */ fields: { /** 自动加入顶级页面。 */ autoAdd: "auto_add" },
    /** 空菜单筛选。 */ queryFields: { /** 隐藏空菜单。 */ hideEmpty: "hide_empty" },
  },
  /** 菜单项接口。 */
  menuItems: {
    /** 集合路径。 */ route: "menu-items",
    /** 允许的请求方法。 */ methods: ["GET", "POST", "DELETE"],
    /** 资源字段映射。 */ fields: {
      /** 链接标题属性。 */ attrTitle: "attr_title",
      /** 关联对象编号。 */ objectId: "object_id",
      /** 菜单顺序。 */ menuOrder: "menu_order",
    },
    /** 菜单顺序筛选。 */ queryFields: { /** 菜单顺序。 */ menuOrder: "menu_order" },
    /** 按菜单顺序排序。 */ orderFields: { /** 菜单顺序。 */ menuOrder: "menu_order" },
  },
  /** 菜单位置接口。 */
  locations: { /** 集合路径。 */ route: "menu-locations", /** 允许的请求方法。 */ methods: ["GET"] },
  /** 插件接口。 */
  plugins: {
    /** 逐段还原请求标识，防止接受其他插件的删除回执。 */
    matchesDeletion: (previous, path) => previous.plugin === decodeURIComponent(path),
    /** 安装和启停插件允许的字段。 */
    writable: ["slug", "status"],
    /** 集合路径。 */ route: "plugins",
    /** 允许的请求方法。 */ methods: ["GET", "POST", "DELETE"],
  },
  /** 主题接口。 */
  themes: { /** 集合路径。 */ route: "themes", /** 允许的请求方法。 */ methods: ["GET"] },
  /** 媒体附件接口。 */
  media: {
    /** 附件移至回收站时必须确认目标状态。 */
    confirmsTrash: (row) => row.status === "trash",
    /** 媒体上传、局部修改和图像操作使用的字段。 */
    writable: [
      "file",
      "slug",
      "meta",
      "title",
      "caption",
      "description",
      "altText",
      "post",
      "generateSubSizes",
      "convertFormat",
      "src",
      "modifiers",
      "action",
    ],
    /** 集合路径。 */ route: "media",
    /** 允许的请求方法。 */ methods: ["GET", "POST", "DELETE"],
    /** 资源字段映射。 */ fields: {
      /** 附件地址。 */ sourceUrl: "source_url",
      /** 文件类型。 */ mimeType: "mime_type",
      /** 媒体大类。 */ mediaType: "media_type",
      /** 替代文本。 */ altText: "alt_text",
      /** 媒体信息。 */ mediaDetails: "media_details",
      /** 待生成尺寸。 */ missingImageSizes: "missing_image_sizes",
      /** 原附件编号。 */ editRoot: "edit_root",
      /** 生成缩略图。 */ generateSubSizes: "generate_sub_sizes",
      /** 转换格式。 */ convertFormat: "convert_format",
    },
    /** 媒体筛选条件。 */ queryFields: {
      /** 媒体大类。 */ mediaType: "media_type",
      /** 文件类型。 */ mimeType: "mime_type",
    },
    /** 验证附件类型并转换嵌套的图片尺寸。 */
    decode(row) {
      if (row.type !== undefined && row.type !== "attachment") throw new Error("Unexpected attachment type.");
      const details = row.mediaDetails;
      if (!isObject(details) || !isObject(details.sizes)) return row;
      const sizes = Object.fromEntries(
        Object.entries(details.sizes).map(([name, size]) => [name, sizeCodec.decode(size)]),
      );
      return { ...row, mediaDetails: { ...details, sizes } };
    },
  },
} as const satisfies Record<string, ControllerDefinition>;
