import type { bindRoute } from "../core/route.js";
import { isObject } from "../../shared/objects.js";

/** 写入前逐级核对父链，零表示顶级，重复编号或回到当前资源均构成循环。 */
export async function validateHierarchy(send: ReturnType<typeof bindRoute>, id: number | undefined, parent: unknown) {
  const seen = new Set<number>(id === undefined ? [] : [id]);
  let current = parent;
  while (current !== undefined && current !== 0) {
    if (typeof current !== "number" || !Number.isSafeInteger(current) || current < 0)
      throw new TypeError("Invalid parent.");
    if (seen.has(current)) throw new TypeError("Resource parent cycle at " + current);
    seen.add(current);
    const { data } = await send({ method: "GET", query: { _fields: "id,parent", context: "edit" } }, String(current));
    if (
      !isObject(data) ||
      data.id !== current ||
      typeof data.parent !== "number" ||
      !Number.isSafeInteger(data.parent) ||
      data.parent < 0
    )
      throw new Error("Cannot verify parent " + current);
    current = data.parent;
  }
}
