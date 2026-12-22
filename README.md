# WordPress TypeScript SDK

`@jellydai/wp-ts-sdk` is an ESM client for the WordPress REST API on Node.js. It includes TypeScript declarations and supports multiple sites, posts, pages, taxonomies, media, classic menus, site settings, plugin management and theme queries.

## Installation

Use Node.js 22.14 or later in an ESM project.

```sh
npm install @jellydai/wp-ts-sdk@2.0.0
```

## Read recent posts

Set `baseUrl` to the root URL of your WordPress site, including any subdirectory. Public posts can be read anonymously.

```ts
import { WordPressClient, createWordPress } from "@jellydai/wp-ts-sdk";

const client = new WordPressClient({ baseUrl: "https://example.com" });
const wp = createWordPress(client);
const { items, pagination } = await wp.getPosts({ perPage: 5 });
console.log(
  pagination.total,
  items.map((post) => post.title),
);
```

For authenticated requests, pass an application password or bearer token through the client's `authentication` option. Create a separate client for each site and identity. See the [authentication example](docs/usage.md#connect-to-a-site).

Map custom post types and taxonomies with `registerPostType()` and `registerTaxonomy()`. For plugins with their own endpoints, use `wp.rest.controller()`. Extensions can reuse the current client through `wp.extend()`.

## Native WordPress endpoints

Paged resources support `iterate()` and `all()`. Set `maxItems` to override the 10,000-item limit. See the [usage guide](docs/usage.md) for cancellation, total request timeouts and request events.

Use `wp.native` for WordPress field names, response headers and endpoints such as comments, cross-resource search, templates and application passwords.

```ts
const { data, pagination } = await wp.native.comments.list({
  post: 42,
  per_page: 10,
  _fields: ["id", "author_name", "content"],
});
```

See the [native endpoint guide](docs/native.md) for site discovery, versioned resources, editor APIs and streaming downloads.

## Development

```sh
npm ci
npm run verify
```

Verification checks formatting, lint rules and types, rebuilds the SDK, then runs the public API type checks and offline tests. See the [usage guide](docs/usage.md) for configuration and the [site verification guide](docs/native.md#verify-a-site) for live checks.

[Usage guide](docs/usage.md) · [Release process](docs/release.md) · [MIT license](LICENSE)
