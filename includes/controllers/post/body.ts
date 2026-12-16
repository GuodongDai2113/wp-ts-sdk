import type { PostConfig } from "../contracts/resource.js";
import type { PostBody } from "../contracts/mutation.js";
import { assertOptionalNonNegativeId, assertDateTime, assertPositiveId } from "../../shared/validation.js";
import { buildTaxonomyBody } from "../content/taxonomy.js";
import { postBodyCodec } from "./fields.js";

/** 核心文章形式枚举。 */
const formats = new Set(["standard", "aside", "chat", "gallery", "link", "image", "quote", "status", "video", "audio"]);
/** 保留站点时间与 GMT 的语义，仅转换日期分隔符。 */
function normalizeDate(value?: string) {
  return typeof value === "string" ? value.replace(/^(\d{4}-\d\d-\d\d) /, "$1T") : value;
}

/** 根据资源能力校验文章专用字段，动态分类字段单独编码。 */
export function buildPostBody(config: PostConfig, input: PostBody) {
  if (input.menuOrder !== undefined && !config.capabilities.menuOrder) throw new TypeError("Unsupported menuOrder.");
  for (const value of [input.commentStatus, input.pingStatus]) {
    if (value !== undefined && value !== "open" && value !== "closed")
      throw new TypeError("Invalid comment or ping status.");
  }
  if (input.sticky !== undefined && (!config.capabilities.sticky || typeof input.sticky !== "boolean"))
    throw new TypeError("Sticky requires an ordinary post and a boolean value.");
  if (input.sticky && input.password) throw new TypeError("Sticky posts cannot be password protected.");
  if (input.template !== undefined && typeof input.template !== "string") throw new TypeError("Invalid template.");
  if (input.format !== undefined && (!config.capabilities.postFormats || !formats.has(input.format)))
    throw new TypeError("Invalid post format.");
  const author = input.author;
  if (author !== undefined) assertPositiveId(author, "Author");
  const date = normalizeDate(input.date);
  const dateGmt = normalizeDate(input.dateGmt);
  assertOptionalNonNegativeId(input.featuredMedia, "Featured media");
  assertOptionalNonNegativeId(input.parent, "Parent");
  if (input.menuOrder !== undefined && !Number.isSafeInteger(input.menuOrder))
    throw new TypeError("menuOrder must be an integer.");
  assertDateTime(date, "date");
  assertDateTime(dateGmt, "dateGmt");
  if (date !== undefined && dateGmt !== undefined) throw new TypeError("Use date or dateGmt, not both.");

  const { categories, tags, taxonomies, ...fixed } = input;
  return {
    ...postBodyCodec.encode({ ...fixed, date, dateGmt }),
    ...buildTaxonomyBody(config, { categories, tags, taxonomies }),
  };
}
