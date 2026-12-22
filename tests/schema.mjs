import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { createWordPress, WordPressClient } from "@jellydai/wp-ts-sdk";

// 对照公开的请求和响应字段，不执行插件提供的代码或将站点配置写入声明文件。
const baseUrl = process.argv[2];
if (!baseUrl) throw new Error("Provide a WordPress site URL.");
const { discovery } = createWordPress(new WordPressClient({ baseUrl, communication: { retryAttempts: 0 } })).native;
const entry = fileURLToPath(new URL("../dist/index.d.ts", import.meta.url));
const contexts = fileURLToPath(new URL("./schema-contexts.mts", import.meta.url));
const program = ts.createProgram([entry, contexts], {
  module: ts.ModuleKind.NodeNext,
  target: ts.ScriptTarget.ES2022,
  strict: true,
  skipLibCheck: true,
});
const checker = program.getTypeChecker();
const exportsByName = new Map(
  checker
    .getExportsOfModule(checker.getSymbolAtLocation(program.getSourceFile(entry)))
    .map((symbol) => [symbol.name, symbol]),
);
const projections = new Map(
  checker
    .getExportsOfModule(checker.getSymbolAtLocation(program.getSourceFile(contexts)))
    .map((s) => [s.name, checker.getDeclaredTypeOfSymbol(s)]),
);
const models = {
  "wp/v2/posts": "NativePost",
  "wp/v2/pages": "NativePage",
  "wp/v2/media": "NativeMedia",
  "wp/v2/users": "NativeUser",
  "wp/v2/comments": "NativeComment",
  "wp/v2/templates": "NativeTemplate",
  "wp/v2/template-parts": "NativeTemplatePart",
  "wp/v2/menu-items": "NativeMenuItem",
  "wp/v2/menus": "NativeMenu",
  "wp/v2/menu-locations": "NativeMenuLocation",
  "wp/v2/blocks": "NativeBlock",
  "wp/v2/navigation": "NativeNavigation",
  "wp/v2/tags": "NativeTerm",
  "wp/v2/categories": "NativeCategory",
  "wp/v2/settings": "NativeSettings",
  "wp/v2/plugins": "NativePlugin",
  "wp/v2/themes": "NativeTheme",
  "wp/v2/statuses": "NativeStatus",
  "wp/v2/types": "NativePostType",
  "wp/v2/taxonomies": "NativeTaxonomy",
  "wp/v2/search": "NativeSearchHit",
  "wp/v2/global-styles/1": "NativeGlobalStyles",
  "wp/v2/global-styles/1/revisions": "NativeStyleRevision",
  "wp/v2/posts/1/revisions": "NativeRevision",
  "wp/v2/templates/theme//home/revisions": "NativeTemplateRevision",
  "wp/v2/sidebars": "NativeSidebar",
  "wp/v2/widgets": "NativeWidget",
  "wp/v2/widget-types": "NativeWidgetType",
  "wp/v2/font-collections": "NativeFontCollection",
  "wp/v2/font-families": "NativeFontFamily",
  "wp/v2/font-families/1/font-faces": "NativeFontFace",
  "wp/v2/icons": "NativeIcon",
  "wp/v2/icon-collections": "NativeIconCollection",
  "wp/v2/view-config": "NativeViewConfig",
  "wp/v2/entity-fields": "NativeEntityFields",
  "wp/v2/entity-actions": "NativeEntityActions",
  "wp/v2/block-types": "NativeBlockType",
  "wp/v2/block-patterns/patterns": "NativePattern",
  "wp/v2/block-patterns/categories": "NativePatternCategory",
  "wp/v2/block-directory/search": "NativeDirectoryBlock",
  "wp/v2/pattern-directory/patterns": "NativeDirectoryPattern",
  "wp-abilities/v1/abilities": "NativeAbility",
  "wp-abilities/v1/categories": "NativeAbilityCategory",
};

/** 保留可选属性的实际值域，区分数组和普通 JSON 对象。 */
function accepts(type, kind) {
  if (type.isUnion()) return type.types.some((item) => accepts(item, kind));
  if (kind === "array") return checker.isArrayType(type);
  if (kind === "object")
    return !checker.isArrayType(type) && Boolean(type.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection));
  const flags = {
    string: ts.TypeFlags.StringLike,
    integer: ts.TypeFlags.NumberLike,
    number: ts.TypeFlags.NumberLike,
    boolean: ts.TypeFlags.BooleanLike,
    bool: ts.TypeFlags.BooleanLike,
    null: ts.TypeFlags.Null,
  };
  return Boolean(type.flags & flags[kind]);
}
/** 递归核对公开字段、枚举及数组元素。动态字典由索引签名覆盖。 */
function verifyField(actual, schema, path) {
  if (!actual) {
    missing.push(path);
    return;
  }
  fields++;
  if (actual.flags & ts.TypeFlags.Unknown) return;
  const members = actual.isUnion() ? actual.types : [actual];
  for (const kind of [schema.type].flat()) if (kind && !accepts(actual, kind)) missing.push(path + " missing " + kind);
  for (const value of schema.enum ?? []) {
    if (typeof value === "string" && !checker.isTypeAssignableTo(checker.getStringLiteralType(value), actual))
      missing.push(path + " missing " + value);
  }
  if (schema.items) {
    const array = members.find((t) => checker.isArrayType(t));
    if (array) verifyField(checker.getIndexTypeOfType(array, ts.IndexKind.Number), schema.items, path + "[]");
  }
  for (const [key, sub] of Object.entries(schema.properties ?? {})) {
    const object = members.find((t) => t.getProperty(key)) ?? members.find((t) => accepts(t, "object"));
    if (object)
      verifyField(checker.getTypeOfPropertyOfType(object, key) ?? object.getStringIndexType(), sub, path + "." + key);
  }
}
const resources = {
  NativePost: "posts",
  NativePage: "pages",
  NativeMedia: "media",
  NativeComment: "comments",
  NativeUser: "users",
  NativeTerm: "tags",
  NativeCategory: "categories",
  NativeMenu: "menus",
  NativeMenuItem: "menuItems",
  NativeTemplate: "templates",
  NativeTemplatePart: "templateParts",
  NativeBlock: "blocks",
  NativeNavigation: "navigation",
  NativeWidget: "widgets",
  NativePlugin: "plugins",
  NativeFontFamily: "fontFamilies",
};
const api = checker.getDeclaredTypeOfSymbol(exportsByName.get("NativeApi"));
let inputs = 0;
function verifyInput(model, action, definition) {
  const resource = checker.getTypeOfPropertyOfType(api, resources[model]);
  const signature = checker.getTypeOfPropertyOfType(resource, action).getCallSignatures()[0];
  const param = signature.parameters[action === "update" ? 1 : 0];
  const declared = checker.getNonNullableType(checker.getTypeOfSymbolAtLocation(param, param.valueDeclaration));
  const type = checker.getBaseConstraintOfType(declared) ?? declared;
  const body = type.isUnion() ? type.types.find((t) => t.symbol?.name !== "FormData") : type;
  const method = action === "list" ? "GET" : "POST";
  const endpoint = definition.endpoints.find((e) => e.methods.includes(method));
  assert.ok(endpoint, model + " " + action);
  for (const [key, arg] of Object.entries(endpoint.args)) {
    // 路由编号由位置参数提供，登录名不可修改，插件上下文通过查询传递，小工具创建不接受现有编号。
    if (
      key === "id" ||
      (action === "update" &&
        ((model === "NativeUser" && key === "username") ||
          (model === "NativePlugin" && ["plugin", "context"].includes(key))))
    )
      continue;
    const prop = body.getProperty(key);
    const path = model + "." + action + "." + key;
    if (!prop) {
      missing.push(path);
      continue;
    }
    inputs++;
    for (const kind of [arg.type].flat())
      if (kind && !accepts(checker.getTypeOfPropertyOfType(body, key), kind)) missing.push(path + " missing " + kind);
    if (arg.required === true && prop.flags & ts.SymbolFlags.Optional) missing.push(path + " must be required");
    const actual = checker.getTypeOfPropertyOfType(body, key);
    if (action !== "list" && definition.schema.properties[key]?.readonly) missing.push(path + " is readonly");
    if (arg.enum && arg.type === "string")
      for (const value of arg.enum)
        if (typeof value === "string" && !checker.isTypeAssignableTo(checker.getStringLiteralType(value), actual))
          missing.push(path + " missing " + value);
  }
  if (action !== "list")
    for (const prop of body.getProperties()) {
      if (definition.schema.properties[prop.name]?.readonly)
        missing.push(model + "." + action + "." + prop.name + " is readonly");
    }
}
let fields = 0;
const skipped = [];
const { data: index } = await discovery.index();
const missing = [];
for (const [route, model] of Object.entries(models)) {
  const symbol = exportsByName.get(model);
  assert.ok(symbol, "Missing public model " + model);
  const type = checker.getDeclaredTypeOfSymbol(symbol);
  const { data } = await discovery.schema(route);
  if (!data.schema?.properties && !index.routes["/" + route] && process.argv.includes("--allow-unavailable")) {
    skipped.push(route);
    continue;
  }
  assert.ok(data.schema?.properties, "Missing schema for " + route);
  for (const [name, schema] of Object.entries(data.schema.properties)) {
    // 用户密码只接受写入，核心架构中的字段不会出现在用户响应里。
    if (model === "NativeUser" && name === "password") continue;
    verifyField(checker.getTypeOfPropertyOfType(type, name), schema, model + "." + name);
    const projection = projections.get(model);
    if (projection && schema.context)
      for (const context of ["view", "embed"]) {
        const visible = checker.getTypeOfPropertyOfType(projection, context);
        if (Boolean(visible.getProperty(name)) !== schema.context.includes(context))
          missing.push(model + "." + name + " context " + context);
      }
  }
  if (resources[model]) {
    verifyInput(model, "list", data);
    verifyInput(model, "create", data);
    const id =
      {
        NativeTemplate: "theme//home",
        NativeTemplatePart: "theme//header",
        NativePlugin: "hello/hello",
        NativeWidget: "text-2",
      }[model] ?? "1";
    verifyInput(model, "update", (await discovery.schema(route + "/" + id)).data);
  }
}
console.log(inputs, "request parameters checked.");
assert.deepEqual(missing, []);
if (skipped.length) console.log("Unavailable routes:", skipped.join(", "));
assert.ok(fields > 0);
console.log(
  "Schema checks passed:",
  Object.keys(models).length - skipped.length,
  "models,",
  fields,
  "response fields.",
);
