import type { QueryParameters } from "../../../client/index.js";

import type { CollectionArgs } from "../../shared/query.js";
export type { CollectionArgs, ReadContext } from "../../shared/query.js";

/** 专用端点支持公共窗口参数以及各自的额外筛选条件。 */
export type ControllerQuery = CollectionArgs &
  QueryParameters & {
    /** 跳过的记录数量，与页码互斥。 */
    offset?: number;
  };
