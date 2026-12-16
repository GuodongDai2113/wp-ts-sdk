/** 对异常上下文移除查询、片段和内嵌凭据，兼容相对重定向地址。 */
export function redactUrl(value: string): string {
  try {
    const url = new URL(value);
    return url.origin + url.pathname;
  } catch {
    return value.split(/[?#]/, 1)[0].replace(/^\/\/[^/]*@/, "//");
  }
}
