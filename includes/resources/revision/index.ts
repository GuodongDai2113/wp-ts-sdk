import type { WordPressContext } from "../../context.js";
import { checkedFields, contextQuery } from "../../controllers/internal.js";
import { assertPositiveId } from "../../shared/validation.js";
import type { ReadContext } from "../../shared/query.js";
import { compactObject } from "../../shared/objects.js";
import { checkOrderedQuery, type OrderedQuery } from "../collection-query.js";
import { content } from "../mappers/post.js";

export interface Revision {
  id: number;
  parent: number;
  author?: number;
  date?: string | null;
  dateGmt?: string | null;
  modified?: string;
  modifiedGmt?: string;
  slug?: string;
  title?: string;
  content?: string;
  excerpt?: string;
}
const orders = ["date", "id", "include", "relevance", "slug", "includeSlugs", "title"] as const;
export interface RevisionQueryArgs extends OrderedQuery {
  orderBy?: (typeof orders)[number];
}
export interface RevisionReadOptions {
  context?: ReadContext;
}
export interface RevisionDeleteOptions {
  force: true;
}

function query(args: RevisionQueryArgs) {
  checkOrderedQuery(args, orders);
  // WordPress 修订集合未设置每页数量时可能返回全部历史。
  return { ...args, perPage: args.perPage ?? 10 };
}

export function createRevisionApi({ rest }: WordPressContext) {
  function forParent(base: "posts" | "pages") {
    function bind(parent: number) {
      assertPositiveId(parent, "Parent id");
      return rest.controller({
        route: base + "/" + parent + "/revisions",
        methods: ["GET", "DELETE"],
        fields: { dateGmt: "date_gmt", modifiedGmt: "modified_gmt" },
        orderFields: { includeSlugs: "include_slugs" },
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
    async function get(parent: number, id: number, options: RevisionReadOptions = {}) {
      assertPositiveId(id, "Revision id");
      const { context } = checkedFields(options, ["context"]);
      const revision = await bind(parent).get<Revision>(String(id), contextQuery(context));
      if (revision.id !== id) throw new Error("Unexpected revision id.");
      return revision;
    }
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
      async list(parent: number, args: RevisionQueryArgs = {}) {
        return bind(parent).page<Revision>(query(args));
      },
      iterate(parent: number, args: RevisionQueryArgs = {}) {
        return bind(parent).iterate<Revision>(query(args));
      },
    };
  }
  const posts = forParent("posts"),
    pages = forParent("pages");
  return {
    getPostRevisions: posts.list,
    getPostRevision: posts.get,
    iteratePostRevisions: posts.iterate,
    deletePostRevision: posts.remove,
    getPageRevisions: pages.list,
    getPageRevision: pages.get,
    iteratePageRevisions: pages.iterate,
    deletePageRevision: pages.remove,
  };
}
