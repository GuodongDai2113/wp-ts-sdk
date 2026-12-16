import type { ImageModifier } from "./types.js";
/** 验证每个操作的必填参数，避免无效裁剪和空操作生成新附件。 */
export function checkModifier(modifier: ImageModifier) {
  if (modifier?.type === "rotate") {
    if (Number.isFinite(modifier.args?.angle) && modifier.args.angle % 360 !== 0) return;
  } else if (modifier?.type === "flip") {
    const flip = modifier.args?.flip;
    if (
      typeof flip?.horizontal === "boolean" &&
      typeof flip.vertical === "boolean" &&
      (flip.horizontal || flip.vertical)
    )
      return;
  } else if (modifier?.type === "crop" && modifier.args) {
    const { left, top, width, height } = modifier.args;
    if (
      [left, top, width, height].every(Number.isFinite) &&
      left >= 0 &&
      top >= 0 &&
      width > 0 &&
      height > 0 &&
      left + width <= 100 &&
      top + height <= 100
    )
      return;
  }
  throw new TypeError("Invalid image modifier.");
}
