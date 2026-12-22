import { verifyConsumer } from "./consumer.mjs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

const { version, exports: entries } = JSON.parse(await readFile("package.json", "utf8"));
const tag = "v" + version;
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error("The release version must follow the x.y.z format.");
if (process.env.GITHUB_REF_TYPE === "tag" && process.env.GITHUB_REF_NAME !== tag)
  throw new Error("The Git tag does not match the version in package.json.");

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
for (const name of ["LICENSE", "README.md", "package.json"])
  if (!files.has(name)) throw new Error("Missing package file: " + name);
for (const name of files)
  if (!/^(?:dist\/.+\.(?:js|d\.ts)|docs\/.+\.md|README\.md|LICENSE|package\.json)$/.test(name))
    throw new Error("Unexpected package file: " + name);
for (const entry of Object.values(entries)) {
  for (const file of Object.values(entry)) {
    if (!files.has(file.replace(/^\.\//, ""))) throw new Error("Missing package entry point: " + file);
  }
}
if (basename(pack.filename) !== pack.filename || pack.version !== version)
  throw new Error("Invalid package filename or version.");
await verifyConsumer(join(output, pack.filename));
const bytes = await readFile(join(output, pack.filename));
const hash = createHash("sha256").update(bytes).digest("hex");
await writeFile(join(output, "SHA256SUMS"), hash + "  " + pack.filename + "\n");
console.log(tag, pack.filename, hash);
