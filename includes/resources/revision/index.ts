import type { WordPressContext } from "../../context.js";
import { checkedFields, contextQuery } from "../../controllers/internal.js";
import { assertPositiveId } from "../../shared/validation.js";
import type { ReadContext } from "../../shared/query.js";
import { compactObject } from "../../shared/objects.js";
import { checkOrderedQuery, type OrderedQuery } from "../collection-query.js";
import { content } from "../mappers/post.js";

/** 文章或页面的一次修订。文本优先取编辑原文，缺失时使用渲染结果。 */
export interface Revision {
  /** 修订自身的编号，用于单条读取和删除。 */
  id: number;
  /** 所属文章或页面的编号，必须与请求路径中的父级一致。 */
  parent: number;
  /** 保存这次修订的用户编号。 */
  author?: number;
  /** 站点本地时间表示的日期，保留服务端返回的空值。 */
  date?: string | null;
  /** 以 GMT 表示的日期，可能为 null。 */
  dateGmt?: string | null;
  /** 按站点本地时间表示的修改时间。 */
  modified?: string;
  /** 按 GMT 表示的修改时间。 */
  modifiedGmt?: string;
  /** 修订自身的别名，可能与父级不同。 */
  slug?: string;
  /** 该版本保存的标题。 */
  title?: string;
  /** 该版本保存的正文，查看上下文中可能含渲染后的 HTML。 */
  content?: string;
  /** 该版本的摘要，缺失时不从正文生成。 */
  excerpt?: string;
}
const orders = ["date", "id", "include", "relevance", "slug", "includeSlugs", "title"] as const;
/** 仅在指定父级的修订集合内筛选，父级类型由所选接口决定。 */
export interface RevisionQueryArgs extends OrderedQuery {
  /** 修订集合支持的排序字段，includeSlugs 对应 REST 的 include_slugs。 */
  orderBy?: (typeof orders)[number];
}
/** 单条修订的读取选项，父级和修订编号由路径参数提供。 */
export interface RevisionReadOptions {
  /** 需要未渲染的内容时可请求 edit，站点仍会检查权限。 */
  context?: ReadContext;
}
/** 修订没有回收站，删除操作不可撤销。 */
export interface RevisionDeleteOptions {
  /** 必须显式传入 true 才会发起删除前的归属检查。 */
  force: true;
}

/** 校验修订集合支持的参数，并为列表和遍历统一分页大小。 */
function query(args: RevisionQueryArgs) {
  checkOrderedQuery(args, orders);
  // WordPress 修订集合未设置每页数量时可能返回全部历史。
  return { ...args, perPage: args.perPage ?? 10 };
}

/** 分别绑定文章和页面的修订接口，防止查询参数改变父级类型。 */
export function createRevisionApi({ rest }: WordPressContext) {
  /** 固定父级资源路径，让列表、单条读取和删除使用同一类父级。 */
  function forParent(base: "posts" | "pages") {
    /** 将父级编号同时用于构造路径和校验响应，避免跨父级读取。 */
    function bind(parent: number) {
      assertPositiveId(parent, "Parent id");
      return rest.controller({
        route: base + "/" + parent + "/revisions",
        methods: ["GET", "DELETE"],
        fields: { dateGmt: "date_gmt", modifiedGmt: "modified_gmt" },
        orderFields: { includeSlugs: "include_slugs" },
        /** 拒绝父级不匹配的响应，再按文章字段规则提取文本。 */
        decode(row) {
          assertPositiveId(row.id, "Revision id");
          if (row.parent !== parent) throw new Error("Unexpected revision parent.");
          return compactObject({
            ...row,
            title: content(row.title),
            content: content(row.content),
            excerpt: content(row.excerpt),
          });
        },
      });
    }
    /** 同时核对父级和修订编号，删除前也依赖此检查。 */
    async function get(parent: number, id: number, options: RevisionReadOptions = {}) {
      assertPositiveId(id, "Revision id");
      const { context } = checkedFields(options, ["context"]);
      const revision = await bind(parent).get<Revision>(String(id), contextQuery(context));
      if (revision.id !== id) throw new Error("Unexpected revision id.");
      return revision;
    }
    /** 先确认永久删除意图，再读取并验证归属。读取失败时不发送删除请求。 */
    async function remove(parent: number, id: number, options: RevisionDeleteOptions) {
      const { force } = checkedFields(options, ["force"]);
      if (force !== true) throw new TypeError("Explicit permanent deletion confirmation required.");
      // 核心单条读取会核对父子关系，删除处理器本身未执行同样的检查。
      await get(parent, id);
      return bind(parent).remove<Revision>(String(id), force, { force }, id);
    }
    return {
      get,
      remove,
      /** 读取指定父级的一页修订及其分页信息。 */
      async list(parent: number, args: RevisionQueryArgs = {}) {
        return bind(parent).page<Revision>(query(args));
      },
      /** 按需加载同一父级的后续页面，逐条产出修订。 */
      iterate(parent: number, args: RevisionQueryArgs = {}) {
        return bind(parent).iterate<Revision>(query(args));
      },
    };
  }
  const posts = forParent("posts"),
    pages = forParent("pages");
  return {
    /** 读取一页文章修订，省略每页条数时按十条请求。 */
    getPostRevisions: posts.list,
    /** 按文章编号和修订编号读取，响应必须同时匹配两者。 */
    getPostRevision: posts.get,
    /** 按指定起点逐条读取文章修订，按需请求后续页面。 */
    iteratePostRevisions: posts.iterate,
    /** 核对修订属于指定文章后永久删除，必须显式传入 force 为 true。 */
    deletePostRevision: posts.remove,
    /** 读取一页页面修订，省略每页条数时按十条请求。 */
    getPageRevisions: pages.list,
    /** 按页面编号和修订编号读取，响应必须同时匹配两者。 */
    getPageRevision: pages.get,
    /** 按指定起点逐条读取页面修订，按需请求后续页面。 */
    iteratePageRevisions: pages.iterate,
    /** 核对修订属于指定页面后永久删除，必须显式传入 force 为 true。 */
    deletePageRevision: pages.remove,
  };
}
