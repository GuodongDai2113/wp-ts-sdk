# WordPress TypeScript SDK

`@jellydai/wp-ts-sdk` is an ESM client for the WordPress REST API on Node.js. It includes TypeScript declarations and supports multiple sites, posts, pages, taxonomies, media, classic menus, site settings, plugin management and theme queries.

## Installation

Use Node.js 22.14 or later in an ESM project.

```sh
npm install @jellydai/wp-ts-sdk@1.0.1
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

Use `createAccountManager()` to manage accounts across sites. Map custom post types and taxonomies with `registerPostType()` and `registerTaxonomy()`. For plugins with their own endpoints, use `wp.rest.controller()`. Extensions can reuse the current client through `wp.extend()`.

## Development

```sh
npm ci
npm run verify
```

Verification checks formatting, lint rules and types, rebuilds the SDK, then runs the public API type checks and offline tests. The [usage guide](docs/usage.md) explains how to run the local WordPress integration tests separately.

[Usage guide](docs/usage.md) · [Release process](docs/release.md) · [MIT license](LICENSE)
