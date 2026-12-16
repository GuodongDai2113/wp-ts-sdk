import { createAccountManager } from "@jellydai/wp-ts-sdk/accounts";

/** 构造仅用于本地读写测试的虚拟账号，每个账号使用不同的测试密码。 */
export function account(name) {
  return { name, username: "tester", siteUrl: "https://example.invalid", appPassword: "fake-secret-" + name };
}

/** 在独立进程内并发新增多个账号，与其他进程竞争同一个临时目录。 */
export async function writeGroup(directory, prefix) {
  const store = createAccountManager({ directory });
  await Promise.all([0, 1, 2].map((id) => store.create(account(prefix + id))));
}
