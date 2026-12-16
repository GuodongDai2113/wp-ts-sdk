# Includes 目录与审查记录

## 模块边界

对外入口为 `@jellydai/wp-ts-sdk/includes`，根包也会重导出这些接口。内部文件路径不属于包的公开接口。

| 位置           | 职责                                                               |
| -------------- | ------------------------------------------------------------------ |
| `index.ts`     | 汇集公开函数、模型和类型                                           |
| `wordpress.ts` | 绑定站点客户端和注册表，组合原生风格接口及扩展上下文               |
| `models/`      | 文章、分类项和查询模型，保留 WordPress 字段语义                    |
| `registry/`    | 维护站点级文章类型、分类法、关联和路由候选索引                     |
| `resources/`   | 媒体、菜单、元数据、站点、插件和主题的专用接口                     |
| `rest/`        | 组合通用资源接口，处理路由、分类字段、实体转换、响应、迭代和批处理 |
| `rest/read/`   | 将查询模型转换为集合筛选参数，执行单条和分页读取                   |
| `rest/write/`  | 拆分写入字段，校验载荷和父级关系，执行创建、更新和删除             |
| `shared/`      | 复用对象、日期、编号等基础校验                                     |

以 `get_posts` 为例，`wordpress.ts` 调用 `rest/read/query-adapter.ts` 构建查询，按注册表解析目标，经 `rest/read/query.ts` 调用 Core，最后由 `rest/entities.ts` 转换为文章模型。新增独立控制器时，可参照 `resources/media.ts`，通过站点工厂绑定客户端。

## 审查发现

以下为目录迁移时的行为记录，尚未修改业务逻辑。源码依据为本机 WordPress 7.2 的 `wp-includes/rest-api/endpoints/`，真实请求仅对 `jd.local` 做读取验证。

### 高优先级：层级分类法忽略偏移量

[查询适配器](rest/read/query-adapter.ts) 和 [通用查询](rest/read/query.ts) 接受所有分类法的 offset。WordPress 的 `class-wp-rest-terms-controller.php` 第 280–283、1154–1159 行仅为非层级分类法开放 offset。站点 OPTIONS 显示 categories 不支持该参数，tags 支持。对 category 传 hide_empty=false，offset 分别为 0 和 1 时均得到编号 1。多页遍历可能重复返回第一页。

建议在通用读取层根据控制器能力统一处理。若保留现有接口，可将层级分类的偏移量换算为页码和首屏跳过条数，单页读取跨页时需要拼接。覆盖 `get_terms`、`iterate_terms` 和 `rest.list/iterate`，同时确认标签仍使用原生 offset。

### 高优先级：空页导致遍历提前结束

[集合迭代器](rest/iterate.ts) 在读取分页信息之前遇到空数组会立即结束。匿名访问媒体集合时，per_page=1 的第一页为空，第二页有一项，但首次调用 `iterate_media({per_page:1}).next()` 返回 done=true。文章控制器第 471、489、517–518 行分别涉及权限过滤、查询总数和响应头，当前页的可见条数可能小于查询窗口。

页码遍历应以受限的总页数作为结束条件。偏移模式按返回条数递增也可能重复读取，需按实际请求窗口推进并确保空页不会死循环。回归用例应包含首屏为空、中间空页、连续空页和提前退出。

### 中优先级：批处理数量配置在发送阶段丢失

[批处理执行器](rest/batch.ts) 将 limits.maxItems 用于分块，却未传给 client.batch。模拟配置 maxItems=26 时，26 条记录组成单块，Core 仍按 25 条拒绝，网络调用为零，执行结果却为 unknown。该测试使用模拟传输，未向站点提交写入。

建议将同一上限传给发送阶段，验证 25、26、自定义较小上限及中途断网。仅在能确认请求尚未发出时标记为未执行。

### 中优先级：永久删除结果缺少明确类型

[通用删除](rest/write/mutation.ts) 将返回值统一声明为 WordPressResourceEntity。文章控制器第 1141–1142 行和分类控制器第 805–806 行的永久删除结果包含 deleted 和 previous，回收站操作则返回实体。当前字段通过索引签名保留，调用方缺少类型提示和删除确认校验。此项仅核对源码，未执行真实删除。

建议区分回收与永久删除的返回类型，复用 [专用接口](rest/endpoints.ts) 的删除确认逻辑，并用模拟响应验证缺失凭据的情况。
