import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

const { version, exports: entries } = JSON.parse(await readFile("package.json", "utf8"));
const tag = "v" + version;
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error("发布版本必须为 x.y.z。");
if (process.env.GITHUB_REF_TYPE === "tag" && process.env.GITHUB_REF_NAME !== tag)
  throw new Error("Git 标签与 package.json 版本不一致。");

const sections = (await readFile("CHANGELOG.md", "utf8")).split(/^## /m);
const notes = sections
  .find((section) => section.split(/\s/)[0] === "[" + version + "]")
  ?.split("\n")
  .slice(1)
  .join("\n")
  .trim();
if (!notes) throw new Error("CHANGELOG.md 缺少当前版本的发布说明。");

const output = "release";
await mkdir(output, { recursive: true });
const [pack] = JSON.parse(
  execFileSync(
    process.execPath,
    [process.env.npm_execpath, "pack", "--json", "--ignore-scripts", "--pack-destination", output],
    {
      /** 通过 npm 返回的 JSON 核验打包清单。 */
      encoding: "utf8",
    },
  ),
);
const files = new Set(pack.files.map(({ path }) => path));
for (const entry of Object.values(entries)) {
  for (const file of Object.values(entry)) {
    if (!files.has(file.replace(/^\.\//, ""))) throw new Error("发布包缺少入口文件 " + file);
  }
}
if (basename(pack.filename) !== pack.filename || pack.version !== version) throw new Error("发布包信息无效。");
const bytes = await readFile(join(output, pack.filename));
const hash = createHash("sha256").update(bytes).digest("hex");
await writeFile(join(output, "SHA256SUMS"), hash + "  " + pack.filename + "\n");
await writeFile(join(output, "notes.md"), notes + "\n");
console.log(tag, pack.filename, hash);
