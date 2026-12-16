import { lookup } from "node:dns/promises";
import assert from "node:assert/strict";
import { createAccountManager } from "@jellydai/wp-ts-sdk/accounts";

export const baseUrl = "http://jd.local";
export const communication = { retryAttempts: 0, requestTimeoutMs: 10000 };

/** 只在域名解析为回环地址且账号唯一时加载本站凭据。 */
export async function localSite() {
  const addresses = await lookup("jd.local", { all: true });
  assert.ok(addresses.length && addresses.every(({ address }) => ["::1", "127.0.0.1"].includes(address)));
  const manager = createAccountManager();
  const accounts = (await manager.list()).filter((a) => a.siteUrl === baseUrl);
  assert.equal(accounts.length, 1, "Expected exactly one local test account for http://jd.local");
  return manager.createClient(accounts[0].name, { communication });
}
