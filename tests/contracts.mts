import { createWordPress, type Post, type Term } from "@jellydai/wp-ts-sdk/includes";
import { WordPressClient } from "@jellydai/wp-ts-sdk/client";
import { createAccountManager } from "@jellydai/wp-ts-sdk/accounts";
import type { Account, RestResponse, User, Revision } from "@jellydai/wp-ts-sdk";

export async function checkContracts() {
  const client = new WordPressClient({ baseUrl: "https://sdk.invalid" });
  const wp = createWordPress(client);
  const post: Promise<Post> = wp.getPost(2);
  const terms: AsyncIterable<Term> = wp.iterateTerms();
  const user: Promise<User> = wp.getCurrentUser("edit");
  const revisions: AsyncIterable<Revision> = wp.iteratePageRevisions(7);
  const revision: Promise<Revision> = wp.getPostRevision(42, 108, { context: "edit" });
  // @ts-expect-error User passwords are write-only
  void (await user).password;
  // @ts-expect-error Creation requires a password
  wp.createUser({ username: "test", email: "test@example.org" });
  // @ts-expect-error The caller must choose what happens to the user's content
  wp.deleteUser(8, { force: true });
  // @ts-expect-error Revisions are scoped to posts or pages
  wp.getPostRevisions(1, { type: "book" });
  // @ts-expect-error A page route cannot be switched to another parent type
  wp.getPageRevisions(1, { type: "post" });
  // @ts-expect-error Revisions cannot be trashed
  wp.deletePageRevision(7, 93, { force: false });
  const account: Promise<Account | null> = createAccountManager().get("sample");
  const response: Promise<RestResponse<{ id: number }>> = wp.extend(({ client }) =>
    client.request<{ id: number }>({ method: "GET", path: "demo/v1" }),
  );
  // @ts-expect-error IDs are numeric
  wp.getPost("2");
  // @ts-expect-error Permanent deletion requires literal confirmation
  wp.deleteMenu(1, false);
  // @ts-expect-error Account summaries do not expose credentials
  void (await account)?.appPassword;
  // @ts-expect-error REST fields are translated by the SDK
  wp.updatePost(1, { featured_media: 2 });
  return { post, terms, response, user, revisions, revision };
}
