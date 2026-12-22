# Native WordPress endpoints

Use `wp.native` when working directly from a WordPress route schema. The SDK keeps native field names, including plugin fields. Most calls return a `RestResponse` with `data`, `status`, `headers` and optional `pagination`. Resource fields can be absent when a site filters its response. The metadata helpers, discovery checks and registration helper return values directly.

```ts
import { WordPressClient, createWordPress } from "@jellydai/wp-ts-sdk";

const client = new WordPressClient({ baseUrl: "https://example.org" });
const wp = createWordPress(client);
const api = wp.native;
const { data: hits } = await api.search({ search: "design", type: "post", subtype: "page" });
const { data: comments, pagination } = await api.comments.list({
  post: 42,
  page: 1,
  per_page: 20,
  _embed: ["author"],
  _fields: ["id", "content", "_links", "_embedded"],
});
```

## TypeScript models

The root and `/includes` entries export native response, input and query types. Fields can be omitted based on the request context, permissions or `_fields`. Use optional access for response values. WordPress accepts plain strings when writing a post title and returns a structured title on reads.

```ts
import type { NativePostFields, NativePostQuery, NativeUserCreate } from "@jellydai/wp-ts-sdk";

const query = { categories: [3], _fields: ["id", "title"] } satisfies NativePostQuery;
const posts = await api.posts.list(query);
const titles = posts.data.map((post) => post.title?.rendered);
const changes = { title: "News", featured_media: 24 } satisfies NativePostFields;
type NewUser = Pick<NativeUserCreate, "username" | "email" | "password">;
```

Creation and updates have separate contracts where the server requires different fields. For example, `users.create` requires a username, email and password. `users.update` accepts partial changes. User responses do not expose a password.

Specify custom read and write types with `api.postType<ReadModel, WriteFields>("books", "library/v1")` or `api.terms<ReadModel, WriteFields>("genres")`. Use `client.request<T>()` for additional plugin-specific fields on core endpoints. These types describe the expected data and do not validate responses at runtime.

## Selecting fields and reading multiple pages

Inline literal arrays and `as const` tuples narrow the top-level fields on standard native reads. A dotted selector retains its root property. Dynamic arrays and comma-separated strings keep the broader model. Explicit `view` and `embed` contexts hide edit-only text and selected core fields. Use `edit` when reading raw post content with sufficient permissions. The server still controls actual visibility.

```ts
const posts = await api.posts.all({ context: "view", _fields: ["id", "title"], per_page: 50 }, { maxItems: 250 });
for await (const post of api.posts.iterate({ context: "edit", _fields: ["id", "content"] })) {
  console.log(post.id, post.content?.raw);
}
```

Paged collections expose `iterate` and `all`. Both stop after 10,000 items by default. Pass a positive safe integer as `maxItems` to change the limit. Use `list` to inspect pagination headers. Automatic pagination requires both WordPress total headers and stops at the smallest page count seen. Pass either `page` or `offset`. An offset is converted into a starting page and a skip within that page. Changes to a collection during traversal can move items across pages.

Resource methods reject attempts to override route identifiers through query parameters, JSON or forms. Supply the identifier only as a method argument. Deleting a user requires `force: true` and an explicit `reassign` value. Passing `false` deletes the user's content.

## Request conventions

- Standard collections support `list(query?, options?)` and `get(id, query?, options?)`. Writable collections add `create(body, query?, options?)`, `update(id, body, query?, options?)` and `delete(id, query?, options?)`. Updates use POST. Use `client.request` for PUT or PATCH.
- Pass JSON objects or a `FormData` for uploads. Use server field names such as `author_name`, `featured_media` and `menu_order`. Nested queries are sent as PHP bracket keys. Use `_fields` and `_embed` together with `_links` and `_embedded` when you want embedded data.
- The final options argument accepts `signal`, `timeoutMs`, `totalTimeoutMs`, `headers`, `authenticated`, `retryAttempts` and `maxResponseBytes`. Write retries default to zero. Treat timeout after a write as an unknown outcome.
- WordPress checks permissions, required fields and resource-specific flags. Deletion can be permanent. For users, supply `force: true` and explicitly choose `reassign`. For revisions, the second argument to `delete` must be literal `true`.
- For a signed-in WordPress session, pass `authentication: { cookie, nonce }` to the client. Supply the login cookie header value and matching REST nonce. The application handles renewal. Anonymous requests remove both headers.

## Resource directory

The route baseline is [WordPress 7.2 core](https://github.com/WordPress/wordpress-develop/blob/7.2/src/wp-includes/rest-api.php). Availability depends on the site, theme, enabled features and permissions.

| SDK members under `wp.native`                                                              | Operations                                                                                                                         |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `posts`, `pages`, `blocks`, `navigation`                                                   | Standard collections with revisions and autosaves                                                                                  |
| `menuItems.autosaves(id)`                                                                  | List, create and read menu item autosaves                                                                                          |
| `templates`, `templateParts`                                                               | Versioned collections keyed by `theme//slug`, plus `lookup({ slug })`                                                              |
| `postType(base, namespace?)`, `terms(base, namespace?)`                                    | Custom collections by REST base, default namespace `wp/v2`                                                                         |
| `comments`, `categories`, `tags`, `menus`, `menuItems`, `patternCategories`                | Standard collections, including moderation by comment status                                                                       |
| `search(query)`                                                                            | Cross-resource search                                                                                                              |
| `types`, `statuses`, `taxonomies`, `menuLocations`                                         | Read-only maps and individual definitions                                                                                          |
| `users`, `userMeta`, `commentMeta`                                                         | User collection with numeric IDs or `me`. Metadata helpers support `get(id, key?)`, `update(id, key, value)` and `delete(id, key)` |
| `applicationPasswords(id)`                                                                 | List, get, introspect, create, rename with update, delete and deleteAll                                                            |
| `media`                                                                                    | Standard collection plus `edit`, `postProcess`, `sideload` and `finalize`                                                          |
| `plugins`, `themes`, `settings`                                                            | Plugin collection, read-only themes and settings get/update                                                                        |
| `blockTypes`, `icons`                                                                      | List, filter with `inNamespace` and get by qualified name                                                                          |
| `renderBlock`, `searchBlocks`, `patterns`, `registeredPatternCategories`, `searchPatterns` | Dynamic rendering, block directory, local patterns and pattern directory                                                           |
| `navigationFallback()`, `urlDetails(url)`, `exportSite()`                                  | Block editor helpers and theme ZIP export                                                                                          |
| `globalStyles`                                                                             | `theme(stylesheet)`, `variations(stylesheet)`, `get(id)`, `update(id, body)`, read-only `revisions(id)`                            |
| `fontCollections`, `fontFamilies`, `fontFaces(familyId)`                                   | Read-only collections, family management and face list/get/create/delete                                                           |
| `widgets`, `widgetTypes`, `sidebars`                                                       | Widget collection, type list/get/encode/render, sidebar list/get/update                                                            |
| `iconCollections`, `viewConfig`, `entityFields`, `entityActions`                           | Icons, editor configuration and entity descriptors                                                                                 |
| `health.test(name)`, `health.directorySizes()`                                             | Site health tests and storage usage                                                                                                |
| `oembed.embed(url)`, `oembed.proxy(url)`                                                   | Local embed data and remote embed lookup                                                                                           |
| `abilities`, `abilityCategories`                                                           | Capability and category discovery, `abilities.run(name, method, input)`                                                            |
| `batch(body)`                                                                              | Raw batch/v1 response. Use `client.batch` for per-item result handling                                                             |

## Discover the site

```ts
const { data: index } = await api.discovery.index();
const { data: definitions } = await api.discovery.namespace("wp/v2");
const { data: schema } = await api.discovery.schema("wp/v2/comments");
const { headers } = await api.discovery.head("wp/v2/posts");
const hasEditor = await api.discovery.hasNamespace("wp-block-editor/v1");
const hasNavigation = await api.discovery.hasRoute("/wp/v2/navigation");
const { postTypes, taxonomies } = await api.discovery.registerResources("view");
```

Route presence checks compare exact route keys in the index, including any pattern syntax. Use `schema` on a concrete path to inspect an individual item. Registration fetches types and taxonomies only when requested. It skips existing names, specialized editor types and unsupported path shapes. Select `edit` with an authorized client to request additional schema details.

## Edit content

The following examples assume an authenticated client and valid IDs. Each write changes the remote site.

```ts
await api.comments.update(9, { status: "approved" });
await api.posts.autosaves(42).create({ content: "Draft" });
const versions = await api.postType("books", "library/v1").revisions(42).list();
const template = await api.templates.get("my-theme//single");
const block = await api.renderBlock("core/latest-posts", { attributes: { postsToShow: 3 } });
const fields = await api.entityFields({ kind: "postType", name: "post" });
await wp.updateMedia(7, { slug: "cover", meta: { credit: "Studio" } });
await wp.updateMenuItem(8, { meta: { icon: "star" } });
```

For dynamic blocks, the SDK defaults to the edit context accepted by the core renderer. Font family and face settings can be supplied as objects in JSON requests. In multipart forms, supply the settings as a JSON string.

For optional client-side image processing, send a form containing `file` and `image_size` to `api.media.sideload(id, form)`, then submit the returned sub-size metadata to `api.media.finalize(id, subSizes)`. Media uploads encode nested metadata using PHP form keys. Use JSON updates to clear metadata or send empty containers.

For application passwords, `api.applicationPasswords("me").introspect()` identifies the current credential. Only the creation response can contain a plaintext password. The SDK does not store it. An application password can be revoked individually by UUID. Calling `deleteAll(true)` revokes every application password for that user.

Inspect a capability with `api.abilities.get(name)` before running it. Pass GET for a read, POST for an update or DELETE for a destructive operation as required by its annotations. The SDK sends input in the query for GET and DELETE, and in JSON for POST.

## Download large exports

`api.exportSite()` returns a buffered byte array. To write one chunk at a time, use the client directly. The application owns the destination and should discard partial output after an error.

```ts
import { open } from "node:fs/promises";

const file = await open("theme.zip", "wx");
try {
  await client.download({ path: "wp-block-editor/v1/export", maxResponseBytes: 100 * 1024 * 1024 }, async (chunk) =>
    file.writeFile(chunk),
  );
} finally {
  await file.close();
}
```

The download waits for the consumer before reading the next chunk and never retries. Consumers can observe the second callback argument, an abort signal, to stop pending writes.

## Verify a site

After building, run `node tests/site.mjs https://your-site.example` against a site you control. This anonymous check uses GET and OPTIONS only. It checks the index, posts schema and a public post query, then reports selected optional routes. It does not test authenticated operations.

Run `node tests/schema.mjs https://your-site.example` from the built repository with development dependencies to compare exported response models against the site's OPTIONS fields, nested types, array elements and enum values. The check also compares selected contexts and list, creation and update parameters for core resources. On sites that hide core routes, add `--allow-unavailable` to report skipped routes. Plugin-added fields can produce differences. This check uses read-only requests.

Add `--routes` to check the methods advertised by the root index against OPTIONS responses for core routes. This uses sample path parameters and does not execute the listed operations. HTTP and HTTPS may advertise different media endpoints.

For a disposable WordPress test site, set `WP_USERNAME` and `WP_APP_PASSWORD` in the shell and run `node tests/live.mjs https://your-test-site.example --write`. This suite requires administrative permissions. It creates and removes test content, media, menus, widgets, a font family, a user and an application password. It can trigger site hooks and notifications. Each run prints a unique marker for locating records after an interruption. These live checks are separate from `npm test`.
