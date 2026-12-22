import type * as M from "./models.js";
import type { NativeContent } from "./resources.js";
import {
  numeric,
  type NativeQuery,
  type NativeOptions,
  type NativeSend,
  type NativeBody,
  type NativeRecord,
} from "./transport.js";
import { pagination, type NativeSelection, type NativeListSelection } from "./collection.js";
/** 读取数组或由标识索引的集合。 */
export function collection<T = NativeRecord[], Q extends NativeQuery = NativeQuery>(send: NativeSend, path: string) {
  return {
    /** 查询集合并保留分页响应头。 */
    list: <const F extends Q = Q>(query?: F, options?: NativeOptions) =>
      send<NativeListSelection<T, F>>("GET", path, query, undefined, options),
  };
}
/** 构建只读集合并对资源标识逐段编码。 */
export function readable<I, T = NativeRecord, L = T[], Q extends NativeQuery = NativeQuery>(
  send: NativeSend,
  path: string,
  key: (id: I) => string,
) {
  return {
    ...collection<L, Q>(send, path),
    /** 读取指定对象。 */
    get: <const F extends NativeQuery = NativeQuery>(id: I, query?: F, options?: NativeOptions) =>
      send<NativeSelection<T, F>>("GET", path + "/" + key(id), query, undefined, options),
  };
}
/** 构造接收 JSON 或表单的写入方法。 */
export function writer<T = NativeRecord, B extends object = NativeBody>(send: NativeSend, path: string) {
  return (body: B, query?: NativeQuery, options?: NativeOptions) => send<T>("POST", path, query, body, options);
}
/** 构建单项可编辑的集合，适用于禁止新增和删除的侧边栏。 */
export function editable<I, T = NativeRecord, B extends object = NativeBody, Q extends NativeQuery = NativeQuery>(
  send: NativeSend,
  path: string,
  key: (id: I) => string,
) {
  return {
    ...readable<I, T, T[], Q>(send, path, key),
    /** 仅更新传入的字段。 */
    update: (id: I, body: B, query?: NativeQuery, options?: NativeOptions) =>
      writer<T, B>(send, path + "/" + key(id))(body, query, options),
  };
}
/** 为标准集合添加创建、更新和删除操作，永久删除由调用方显式指定。 */
export function crud<
  I,
  T = NativeRecord,
  B extends object = NativeBody,
  C extends object = B,
  Q extends NativeQuery = NativeQuery,
>(send: NativeSend, path: string, key: (id: I) => string) {
  return {
    ...editable<I, T, B, Q>(send, path, key),
    /** 通过集合路由创建对象。 */
    create: writer<T, C>(send, path),
    /** 删除单个资源，保留原生回收站及永久删除响应。 */
    delete: (id: I, query?: NativeQuery, options?: NativeOptions) =>
      send<M.NativeDeletion<T>>("DELETE", path + "/" + key(id), query, undefined, options),
  };
}
/** 为支持历史记录的资源建立只读版本集合。 */
export function history<R = M.NativeRevision>(send: NativeSend, path: string) {
  return { ...readable<number, R>(send, path + "/revisions", numeric), ...pagination<R>(send, path + "/revisions") };
}
/** 菜单项仅支持自动保存，不应由此推断该类型也支持修订历史。 */
export function autosaves<I, B extends object = NativeBody, R = M.NativeRevision>(
  send: NativeSend,
  path: string,
  key: (id: I) => string,
) {
  return (id: I) => {
    const base = path + "/" + key(id) + "/autosaves";
    return {
      ...readable<number, R>(send, base, numeric),
      /** 保存当前用户的编辑内容。 */
      create: writer<R, B>(send, base),
    };
  };
}
/** 为文章类型添加版本和自动保存子资源。 */
export function versioned<
  I,
  T = NativeContent,
  B extends object = NativeBody,
  Q extends NativeQuery = NativeQuery,
  C extends object = B,
  R = M.NativeRevision,
>(send: NativeSend, path: string, key: (id: I) => string) {
  return {
    ...crud<I, T, B, C, Q>(send, path, key),
    /** 绑定指定父对象的修订版本。 */
    revisions(id: I) {
      const parent = path + "/" + key(id);
      return {
        ...history<R>(send, parent),
        /** 版本不能移入回收站，必须明确确认永久删除。 */
        delete(revision: number, force: true, options?: NativeOptions) {
          if (force !== true) throw new TypeError("Revision deletion requires force=true.");
          return send<{ deleted: true; previous: R }>(
            "DELETE",
            parent + "/revisions/" + numeric(revision),
            { force },
            undefined,
            options,
          );
        },
      };
    },
    /** 绑定指定父对象的自动保存，不提供原生未开放的删除操作。 */
    autosaves: autosaves<I, B, R>(send, path, key),
  };
}
export function pagedCrud<
  I,
  T,
  B extends object = NativeBody,
  C extends object = B,
  Q extends NativeQuery = NativeQuery,
>(send: NativeSend, path: string, key: (id: I) => string) {
  return { ...crud<I, T, B, C, Q>(send, path, key), ...pagination<T, Q>(send, path) };
}
export function pagedVersioned<T, B extends object, Q extends NativeQuery = NativeQuery>(
  send: NativeSend,
  path: string,
  key: (id: number) => string,
) {
  return { ...versioned<number, T, B, Q>(send, path, key), ...pagination<T, Q>(send, path) };
}
/** 保留搜索函数的调用方式，分页操作与其他集合一致。 */
export function pagedSearch<T, Q extends NativeQuery = NativeQuery>(send: NativeSend, path: string) {
  return Object.assign(collection<T[], Q>(send, path).list, pagination<T, Q>(send, path));
}
export function pagedReadable<T>(send: NativeSend, path: string, key: (id: string) => string) {
  return { ...readable<string, T>(send, path, key), ...pagination<T>(send, path) };
}
