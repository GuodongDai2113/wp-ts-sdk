# WordPress TypeScript SDK usage guide

The SDK provides an ESM client for the WordPress REST API, local account management and methods for working with WordPress resources. Use Node.js 22.14 or later and npm.

## Install the SDK

Run `npm install @jellydai/wp-ts-sdk@1.0.1` in your application. If you downloaded the archive from GitHub Releases, run `npm install ./jellydai-wp-ts-sdk-1.0.1.tgz` instead. For JavaScript examples, use an `.mjs` file or set `"type": "module"` in `package.json`.

## Connect to a site

The root entry point exports the full SDK. You can also import the HTTP client from `@jellydai/wp-ts-sdk/client`, the account manager from `@jellydai/wp-ts-sdk/accounts` and the WordPress API from `@jellydai/wp-ts-sdk/includes`.

For public requests, pass the site root directly to the client.

```ts
import { WordPressClient, createWordPress } from "@jellydai/wp-ts-sdk";

const client = new WordPressClient({ baseUrl: "https://example.com" });
const wp = createWordPress(client);
const { items, pagination } = await wp.getPosts({ perPage: 10, page: 1 });
```

For authenticated requests, use `createAccountManager()` from the root entry point or `/accounts`. The following example assumes you have saved an account named `my-site`. The account manager loads the file lock library on the first write.

```ts
import { createAccountManager } from "@jellydai/wp-ts-sdk/accounts";
import { createWordPress } from "@jellydai/wp-ts-sdk/includes";

const accounts = createAccountManager();
const client = await accounts.createClient("my-site");
const wp = createWordPress(client);
const site = wp.extend(({ client }) => client.toJSON());
const posts = await wp.getPosts({ perPage: 10 });
```

Extensions receive the same client you passed to `createWordPress()`. TypeScript preserves members such as `name`, `siteUrl` and `batch()` on account clients. For standard resource operations, you can also supply a custom requester that implements `RestRequester`.

Each client keeps the site URL, name and credentials it received at creation. Editing or removing a local account leaves existing clients and server credentials intact. Call `createClient()` again to pick up changes.

## Work with resources

Classes and types use PascalCase. Methods and properties use camelCase. Posts expose fields such as `id`, `type`, `title`, `author` and `status`. The author is a numeric ID. Timestamps retain the ISO 8601 strings returned by WordPress. For titles, excerpts and content, the SDK prefers raw text when available and falls back to rendered text.

### Register custom routes

Registration updates the local routing table. The site must already expose the corresponding endpoints.

```ts
const book = wp.registerPostType("book", { showInRest: true, restBase: "books" });
const genre = wp.registerTaxonomy("genre", book.slug, { showInRest: true, restBase: "book_genres" });

const page = await wp.getPosts({
  type: book.slug,
  perPage: 10,
  orderBy: "date",
  order: "desc",
  taxQuery: [{ taxonomy: genre.slug, terms: [2] }],
});
const terms = await wp.getTerms({ taxonomy: genre.slug, hideEmpty: false });
```

Set `restNamespace` during registration if the endpoint uses a namespace other than `wp/v2`. Different namespaces can share a `restBase`. The registry identifies resources by `slug`. A taxonomy's `types` list holds the associated post types. The `showInRest` and `builtIn` options control local routing.

A post's `taxonomies` property maps taxonomy slugs to arrays of term IDs. Fields omitted by the server remain absent.

### Query and update records

`getPosts` and `getTerms` return one page of items and pagination metadata. `queryPosts` and `queryTerms` also retain the query model and normalized `params`. Use `iteratePosts` or `iterateTerms` to read one item at a time. Choose either `page` or `offset` for pagination. Each query takes a single type slug and an integer `perPage` from 1 to 100.

Use an authenticated client with the appropriate permissions for writes. Pass the record ID and the fields to update as separate arguments.

```ts
const draft = await wp.createPost({ title: "First draft", status: "draft" });
await wp.updatePost(draft.id, { title: "Revised draft", featuredMedia: 7 });
await wp.updateTerm(7, { taxonomy: "genre", name: "Literature" });
```

The SDK translates `perPage`, `orderBy` and `featuredMedia` to `per_page`, `orderby` and `featured_media`. Use REST field names in direct `client.request` calls and batch requests. The generic `wp.rest` API returns raw response entities. Custom taxonomy slugs, metadata keys and plugin fields retain their original names.

### Work with site users

Use `getUsers` for one page and `iterateUsers` for all matching users. `queryUsers` returns the normalized `params`, `users`, `userCount`, `foundUsers`, `maxNumPages` and `pagination`. WordPress restricts some filters and profile fields to authorized callers.

```ts
const editors = await wp.getUsers({ roles: ["editor"], orderBy: "registeredDate" });
const author = await wp.getUser(8);
const me = await wp.getCurrentUser("edit");
await wp.updateCurrentUser({ description: "Technical editor" });
```

`createUser` requires a username, email and password. Use `updateUser(id, fields)` to edit a profile. Passwords are write-only. Both `deleteUser(id, options)` and `deleteCurrentUser(options)` permanently delete the site user. Pass `{ force: true, reassign: 4 }` to transfer content to user 4. Choosing `reassign: false` can delete the user's content. Local SDK accounts remain unchanged.

### Read post and page revisions

Use a client with permission to edit the parent. The first ID identifies the parent and the second identifies a revision. Lists default to 10 revisions per page. Text fields prefer raw values when available.

```ts
const history = await wp.getPostRevisions(42, { perPage: 5, order: "desc" });
const postVersion = await wp.getPostRevision(42, 108, { context: "edit" });
const pageHistory = await wp.getPageRevisions(7);
const pageVersion = await wp.getPageRevision(7, 93);
```

Use `iteratePostRevisions` or `iteratePageRevisions` to traverse pages. Both `deletePostRevision(parentId, revisionId, { force: true })` and `deletePageRevision(parentId, revisionId, { force: true })` first read the revision to verify its parent. Deletion is permanent and returns a receipt with the previous revision.

## Configure plugin controllers

The client handles the site URL, authentication, transport and retries. Controllers bind endpoints to that client and handle method restrictions, field mapping, pagination and response validation. Resources define routes, capabilities and operations.

For plugins that use the core post or term endpoints, use `registerPostType` and `registerTaxonomy`. Inspect `wp.rest.getConfig(target).capabilities` to check support for hierarchies, menu ordering, post formats, sticky posts, trash and offset pagination. The next operation resolves the configuration again after registry changes.

For a plugin with its own REST namespace, bind a controller with `wp.rest.controller()`. This example assumes the site exposes `demo/v1/books`.

```ts
interface Book {
  id: number;
  displayName: string;
}

const books = wp.rest.controller({
  namespace: "demo/v1",
  route: "books",
  methods: ["GET", "POST"],
  fields: { displayName: "display_name" },
  writable: ["displayName"],
  queryFields: { inStock: "in_stock" },
  orderFields: { displayName: "display_name" },
});

const first = await books.page<Book>({ perPage: 10, inStock: true, orderBy: "displayName" });
const detail = await books.get<Book>("7");
await books.post<Book>({ displayName: "New title" }, "7");
```

The route is relative to the namespace. Controllers default to read-only access. Here, `methods` enables writes and `writable` limits them to `displayName`. The `fields` mapping applies to both request bodies and responses. Use `queryFields` for parameter names and `orderFields` for sort values.

You can also import `createController(client, definition)` directly to reuse an existing client. WordPress handles route registration and permission checks on the server.

| Method                                  | Expected endpoint                                                    |
| --------------------------------------- | -------------------------------------------------------------------- |
| `get`, `post`                           | A collection, resource or subpath returning one object               |
| `page`, `iterate`                       | A paginated collection with valid item and page totals               |
| `list`, `map`                           | An unpaginated array of objects or a dictionary keyed by identifier  |
| `delete(id, force)`                     | A resource with a numeric ID supporting trash and permanent deletion |
| `remove(path, true, query, expectedId)` | A permanent deletion endpoint requiring explicit confirmation        |

Field mappings apply only to top-level keys. Undeclared extension fields and nested metadata keep their original names. The controller throws if a response contains both the original and mapped names for a field. TypeScript generics describe the expected return type. Use `decode` for runtime validation or to process known nested structures. Use server field names when uploading `FormData`.

If a batch confirmation callback throws, the SDK marks the item as `unknown`, processes other responses already received and marks later unsent chunks as `notExecuted`. Check the server state before retrying a write.

## Verify a source checkout

Run these commands in the SDK repository.

```sh
npm ci
npm run verify
```

`npm run build` clears `dist/` and generates JavaScript and TypeScript declarations. `npm test` builds the SDK, checks public types and runs offline tests with Node's test runner. These cover public exports, simulated REST requests and concurrent account operations using temporary directories and dummy credentials. `npm run verify` also checks formatting, lint rules and source types.

The integration tests in `tests/integration/` require `jd.local` to resolve to a loopback address and exactly one local test account for `http://jd.local`. Run `npm run test:integration` to execute them. Write tests are skipped by default. Set `WP_TS_JD_WRITE=1` only on a disposable test site because those tests create, modify and permanently delete resources.
