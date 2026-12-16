import { termTarget } from "../../controllers/internal.js";

import type { WordPressContext } from "../../context.js";
import { isPlainObject } from "../../shared/objects.js";
import type { TermQueryArgs } from "../../models/term-query.js";
import { termQueryInput } from "./query.js";
import { termFromRest } from "../mappers/term.js";
import { normalizeTermWrite, type TermWriteFields } from "./fields.js";
/** 绑定分类项的读取、遍历和写入操作。 */
export function createTermApi({ rest }: WordPressContext) {
  /** 读取一页分类项并使用本次解析的分类法构造模型。 */
  async function readTerms(args: TermQueryArgs) {
    const { query, request } = termQueryInput(args);
    const page = await rest.list(request);
    const terms = page.items.map((row) => termFromRest(row, query.params.taxonomy));
    return { query, terms, pagination: page.pagination };
  }
  /** 执行分类项查询并保留规范化参数和分页统计。 */
  async function queryTerms(args: TermQueryArgs = {}) {
    const { query, terms, pagination } = await readTerms(args);
    return Object.assign(query, {
      /** 本页分类项。 */
      terms,
      /** 本页实际数量。 */
      termCount: terms.length,
      /** 匹配的分类项总数。 */
      foundTerms: pagination.total,
      /** 总页数。 */
      maxNumPages: pagination.totalPages,
      /** 本次 REST 响应的分页信息。 */
      pagination,
    });
  }
  /** 按编号更新分类项，资源身份与写入内容分离。 */
  async function updateTerm(id: number, input: TermWriteFields) {
    if (arguments.length !== 2) throw new TypeError("Expected term id and fields.");
    const { type, data } = normalizeTermWrite(input);
    const target = termTarget(type);
    return termFromRest(await rest.update({ target, id, data }), type);
  }
  return {
    /** 以页码或偏移量逐条遍历分类项，提前退出不会预取下一页。 */
    iterateTerms(args: TermQueryArgs = {}) {
      if (!isPlainObject(args)) throw new TypeError("Expected plain query fields.");
      const filters = structuredClone(args);
      if (filters.page !== undefined && filters.offset !== undefined) throw new TypeError("Choose page or offset.");
      /** 按需解析分类法，保留调用方指定的起始位置。 */
      async function* terms() {
        const { query, request } = termQueryInput(filters);

        for await (const row of rest.iterate(request)) yield termFromRest(row, query.params.taxonomy);
      }
      return terms();
    },
    queryTerms,
    updateTerm,
    /** 按分类法和编号读取单个分类项。 */
    async getTerm(id: number, taxonomy = "category", context?: "view" | "edit") {
      const target = termTarget(taxonomy);
      return termFromRest(await rest.get({ target, id, context }), taxonomy);
    },
    /** 按原生分类条件读取一页分类项及分页信息。 */
    async getTerms(args: TermQueryArgs = {}) {
      const { terms, pagination } = await readTerms(args);
      return { items: terms, pagination };
    },
    /** 在指定分类法下创建分类项。 */
    async createTerm(input: TermWriteFields) {
      if (arguments.length !== 1 || !isPlainObject(input)) throw new TypeError("Expected one term object.");
      const { type: taxonomy, data } = normalizeTermWrite(input);
      const target = termTarget(taxonomy);
      return termFromRest(await rest.create({ target, data }), taxonomy);
    },

    /** 分类项无回收站，直接使用分类端点的永久删除策略。 */
    async deleteTerm(id: number, taxonomy = "category") {
      return rest.delete({ target: termTarget(taxonomy), id });
    },
  };
}
