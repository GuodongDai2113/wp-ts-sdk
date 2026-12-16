import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores(["dist/**", "coverage/**", "release/**"]),
  {
    /** 对工具脚本、测试及 SDK 源码执行基础规则。 */
    files: ["**/*.{js,mjs,ts,mts}"],
    /** 使用 ESLint 推荐的错误检查。 */
    extends: [js.configs.recommended],
  },
  {
    /** 脚本及运行时测试使用 Node.js 内置全局变量。 */
    files: ["**/*.{js,mjs}"],
    /** 仅声明 Node.js 的内置运行环境。 */
    languageOptions: { globals: globals.nodeBuiltin },
  },
  {
    /** 通过 TypeScript 解析器检查源码和公开类型测试。 */
    files: ["**/*.{ts,mts}"],
    /** 自动替换与类型语法冲突的基础规则。 */
    extends: [tseslint.configs.recommended],
  },
  {
    /** 账号文件解析与密钥异常需脱敏，禁止向上层暴露原始异常。 */
    files: ["core/accounts/store.ts"],
    /** 保留面向调用方的安全错误信息。 */
    rules: { "preserve-caught-error": "off" },
  },
  {
    /** 路径与文件名校验正则有意匹配控制字符。 */
    files: ["core/rest/url.ts", "includes/resources/media.ts", "includes/resources/software.ts"],
    /** 允许显式列出被拒绝的控制字符范围。 */
    rules: { "no-control-regex": "off" },
  },
);
