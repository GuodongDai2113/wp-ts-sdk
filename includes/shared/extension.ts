/** 校验并逐段编码插件入口和主题目录，禁止把路径分隔符当成名称发送。 */
export function extensionPath(base: "plugins" | "themes", key: string) {
  if (typeof key !== "string") throw new TypeError("Invalid software identifier.");
  const parts = key.split("/");
  if (
    parts.length > 2 ||
    parts.some(
      (part) =>
        !part.trim() ||
        part === "." ||
        part === ".." ||
        /[\\:<>*?"|#%]/.test(part) ||
        Array.from(part).some((char) => char.charCodeAt(0) < 32) ||
        (base === "plugins" && part.includes(".")),
    )
  )
    throw new TypeError("Invalid software identifier.");
  return parts.map(encodeURIComponent).join("/");
}

/** 严格校验状态值，列表采用 WordPress 接受的多值参数。 */
export function extensionStatuses<T extends string>(value: T | T[] | undefined, allowed: readonly T[]) {
  if (value === undefined) return undefined;
  const values = Array.isArray(value) ? value : [value];
  if (!values.length || values.some((v) => !allowed.includes(v))) throw new TypeError("Invalid software status.");
  return values;
}
