import { execFileSync } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** 在项目外离线安装待发布文件，防止包自引用或开发依赖掩盖缺失的文件。 */
export async function verifyConsumer(archive) {
  const cwd = await mkdtemp(join(tmpdir(), "wp-ts-consumer-"));
  try {
    await writeFile(join(cwd, "package.json"), JSON.stringify({ private: true, type: "module" }));
    execFileSync(
      process.execPath,
      [
        process.env.npm_execpath,
        "install",
        "--offline",
        "--no-audit",
        "--no-fund",
        "--ignore-scripts",
        resolve(archive),
      ],
      { cwd, stdio: "inherit" },
    );
    const source = `import {WordPressClient,createWordPress} from "@jellydai/wp-ts-sdk";
 import {WordPressClient as Client} from "@jellydai/wp-ts-sdk/client";
 import {createWordPress as create} from "@jellydai/wp-ts-sdk/includes";
 if(Client!==WordPressClient||create!==createWordPress)throw Error("Inconsistent package exports.");
 const api=create(new Client({baseUrl:"https://example.invalid",fetchImplementation:async()=>Response.json([{id:1}],{headers:{"X-WP-Total":"1","X-WP-TotalPages":"1"}})})).native;
 const posts=await api.posts.all({_fields:["id"]});
 if(posts[0].id!==1)throw Error("Incorrect response.");
 `;
    await writeFile(join(cwd, "consumer.mts"), source);
    execFileSync(
      process.execPath,
      [
        fileURLToPath(new URL("../node_modules/typescript/bin/tsc", import.meta.url)),
        "--strict",
        "--target",
        "ES2022",
        "--module",
        "NodeNext",
        "consumer.mts",
      ],
      { cwd, stdio: "inherit" },
    );
    execFileSync(process.execPath, ["consumer.mjs"], { cwd, stdio: "inherit" });
    console.log("Installed package passed runtime and type checks.");
  } finally {
    await rm(cwd, { recursive: true, force: true, maxRetries: 3 });
  }
}
