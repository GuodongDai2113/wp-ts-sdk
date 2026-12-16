import type { ObjectType } from "./object-type.js";

/** 索引按注册表实例隔离，不在公开对象上挂载内部查询方法。 */
const indexes = new WeakMap<object, ReturnType<typeof createRouteIndex>>();

/** 同一个集合名在不同命名空间可以对应不同资源。 */
function routeKey(type: ObjectType) {
  return ((type.restNamespace || "wp/v2") + "/" + (type.restBase || type.slug)).toLowerCase();
}

/** 创建站点独立的动态路由索引。 */
export function createRouteIndex() {
  /** 路由按小写索引，保留同名候选以便解析时拒绝歧义。 */
  const routes = new Map<string, Set<ObjectType>>();
  /** 安装路由索引，并跟踪允许在注册后调整的 REST 属性。 */
  function indexType(type: ObjectType) {
    /** 根据当前 REST 路由加入候选集。 */
    function addRoute() {
      const key = routeKey(type);
      const entries = routes.get(key) ?? new Set<ObjectType>();
      entries.add(type);
      routes.set(key, entries);
    }
    for (const key of ["restBase", "restNamespace", "showInRest", "hierarchical"] as const) {
      let value = type[key];
      Object.defineProperty(type, key, {
        /** 保持属性可以被枚举和序列化。 */
        enumerable: true,
        /** 读取原始注册参数。 */
        get() {
          return value;
        },
        /** 调整路由前清理旧索引，保证下一次查询使用新配置。 */
        set(next: typeof value) {
          if (value === next) return;
          if (key === "showInRest" || key === "hierarchical" ? typeof next !== "boolean" : typeof next !== "string")
            throw new TypeError("Invalid " + key);
          const old = routeKey(type);
          const entries = routes.get(old);
          entries?.delete(type);
          if (!entries?.size) routes.delete(old);
          value = next;
          addRoute();
        },
      });
    }
    addRoute();
  }

  /** 获取与所选类型共享路由的注册项，调用方通过注册表读取可见定义。 */
  function candidates(type: ObjectType) {
    return [...(routes.get(routeKey(type)) ?? [])];
  }
  return { indexType, candidates };
}

/** 绑定注册表和索引，注册表释放后不再保留索引。 */
export function bindRouteIndex(registry: object, index: ReturnType<typeof createRouteIndex>) {
  indexes.set(registry, index);
}

/** 对外部实现的注册表允许资源层回退到按类型枚举。 */
export function routeCandidates(registry: object, type: ObjectType) {
  return indexes.get(registry)?.candidates(type);
}
