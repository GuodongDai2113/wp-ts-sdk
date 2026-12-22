import type * as SDK from "@jellydai/wp-ts-sdk";
export type NativePost = { [C in "view" | "edit" | "embed"]: SDK.NativeSelection<SDK.NativePost, { context: C }> };
export type NativePage = { [C in "view" | "edit" | "embed"]: SDK.NativeSelection<SDK.NativePage, { context: C }> };
export type NativeUser = { [C in "view" | "edit" | "embed"]: SDK.NativeSelection<SDK.NativeUser, { context: C }> };
export type NativeMedia = { [C in "view" | "edit" | "embed"]: SDK.NativeSelection<SDK.NativeMedia, { context: C }> };
export type NativeComment = {
  [C in "view" | "edit" | "embed"]: SDK.NativeSelection<SDK.NativeComment, { context: C }>;
};
export type NativeBlock = { [C in "view" | "edit" | "embed"]: SDK.NativeSelection<SDK.NativeBlock, { context: C }> };
export type NativeNavigation = {
  [C in "view" | "edit" | "embed"]: SDK.NativeSelection<SDK.NativeNavigation, { context: C }>;
};
export type NativeTemplate = {
  [C in "view" | "edit" | "embed"]: SDK.NativeSelection<SDK.NativeTemplate, { context: C }>;
};
export type NativeTemplatePart = {
  [C in "view" | "edit" | "embed"]: SDK.NativeSelection<SDK.NativeTemplatePart, { context: C }>;
};
export type NativeMenu = { [C in "view" | "edit" | "embed"]: SDK.NativeSelection<SDK.NativeMenu, { context: C }> };
export type NativeTerm = { [C in "view" | "edit" | "embed"]: SDK.NativeSelection<SDK.NativeTerm, { context: C }> };
export type NativeCategory = {
  [C in "view" | "edit" | "embed"]: SDK.NativeSelection<SDK.NativeCategory, { context: C }>;
};
export type NativeMenuItem = {
  [C in "view" | "edit" | "embed"]: SDK.NativeSelection<SDK.NativeMenuItem, { context: C }>;
};
export type NativeWidget = { [C in "view" | "edit" | "embed"]: SDK.NativeSelection<SDK.NativeWidget, { context: C }> };
