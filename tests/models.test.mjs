import assert from "node:assert/strict";
import { test } from "node:test";
import { PostQuery, TermQuery, TaxQuery, Post, Term, createWordPress } from "@jellydai/wp-ts-sdk/includes";

test("Entity and query defaults omit internal PHP state", () => {
  const post = new Post({ id: 1 });
  for (const key of ["filter", "pinged", "to_ping", "post_content_filtered"])
    assert.equal(Object.hasOwn(post, key), false);
  assert.equal(Object.hasOwn(new Term({ id: 1 }), "filter"), false);
  const query = new PostQuery({ search: "Test", sticky: false });
  assert.deepEqual(query.params, { search: "Test", sticky: false, type: "post" });
  const term = new TermQuery({ parent: 0, hideEmpty: false, perPage: 2 });
  assert.deepEqual(term.params, {
    taxonomy: "category",
    parent: 0,
    hideEmpty: false,
    perPage: 2,
    orderBy: "name",
    order: "asc",
  });
});

test("Query models reject PHP parameters, multiple collections and invalid pagination", () => {
  assert.throws(() => new PostQuery({ cache_results: true }), /cache_results/);
  assert.throws(() => new TermQuery({ meta_query: [] }), /meta_query/);
  assert.throws(() => new PostQuery({ type: ["post", "page"] }), /single/);
  assert.throws(() => new TermQuery({ taxonomy: [] }), /single/);
  for (const size of [-2, -1, 0, 101, 1.5]) {
    assert.throws(() => new PostQuery({ perPage: size }));
    assert.throws(() => new TermQuery({ perPage: size }));
  }
  assert.throws(() => new TermQuery({ page: 1, offset: 0 }), /offset/);
});

test("Taxonomy queries isolate inputs and reject nesting, unknown operators and non-ID terms", async () => {
  const terms = ["2", 3];
  const clause = { taxonomy: "category", terms };
  const query = new TaxQuery([clause]);
  terms.push(4);
  assert.deepEqual(query.queries[0].terms, [2, 3]);
  const wp = createWordPress({
    /** 所有非法筛选条件都应在发出请求前被拒绝。 */
    async request() {
      assert.fail("Unexpected request");
    },
  });
  for (const taxQuery of [
    [{ clauses: [clause] }],
    [{ ...clause, field: "slug" }],
    [{ ...clause, operator: "EXISTS" }],
    [{ ...clause, terms: ["abc"] }],
    { relation: "XOR", clauses: [clause] },
  ])
    await assert.rejects(wp.getPosts({ taxQuery }), /Unsupported|Invalid|positive integers/);
});

test("Public APIs use TypeScript naming and post requests preserve extension keys alongside REST fields", async () => {
  const calls = [];
  const wp = createWordPress({
    /** 捕获文章请求并模拟编辑上下文的响应与分页头。 */
    async request(request) {
      calls.push(request);
      const row = {
        id: 9,
        type: "book",
        title: { raw: "Example" },
        author: 7,
        date_gmt: "2026-01-01T00:00:00",
        featured_media: 3,
        custom_key: 42,
      };
      return request.method === "GET" ? { data: [row], pagination: { total: 1, totalPages: 1 } } : { data: row };
    },
  });
  const book = wp.registerPostType("book", { restBase: "books", showInRest: true });
  const genre = wp.registerTaxonomy("genre", "book", { restBase: "book_genre", showInRest: true });
  assert.equal(book.slug, "book");
  assert.deepEqual(genre.types, ["book"]);
  const result = await wp.queryPosts({
    type: "book",
    search: "Example",
    perPage: 3,
    author: [7, 8],
    authorExclude: [5],
    slug: ["demo"],
    orderBy: "includeSlugs",
    taxQuery: [{ taxonomy: "genre", terms: [2] }],
  });
  const { query, path } = calls[0];
  assert.equal(path, "wp/v2/books");
  assert.equal(query.per_page, 3);
  assert.equal(query.orderby, "include_slugs");
  assert.equal(query.author, "7,8");
  assert.equal(query.author_exclude, "5");
  assert.equal(query.book_genre, "2");
  assert.equal(result.posts[0].dateGmt, "2026-01-01T00:00:00");
  assert.equal(result.posts[0].author, 7);
  assert.equal(result.posts[0].restFields.custom_key, 42);
  const meta = { my_key: { keepThisKey: false } };
  const post = await wp.updatePost(9, {
    type: "book",
    title: "Example",
    featuredMedia: 3,
    commentStatus: "closed",
    taxonomies: { genre: [2] },
    meta,
  });
  assert.equal(post.featuredMedia, 3);
  assert.deepEqual(calls[1].body, {
    title: "Example",
    featured_media: 3,
    comment_status: "closed",
    book_genre: [2],
    meta,
  });
  for (const value of [wp, wp.registry, book, genre, post, result.params])
    assert.ok(Object.keys(value).every((key) => !key.includes("_")));
  await assert.rejects(wp.getPosts({ posts_per_page: 2 }), /Unsupported/);
  await assert.rejects(wp.createPost({ post_title: "Legacy field" }), /not supported/);
  assert.equal(calls.length, 2);
});

test("Dedicated endpoints map known fields and preserve media size names and custom keys", async () => {
  const wp = createWordPress({
    /** 模拟服务端返回的原始字段和嵌套的媒体尺寸。 */
    async request({ path }) {
      if (path === "wp/v2/settings") return { data: { posts_per_page: 5, use_smilies: false } };
      if (path === "wp/v2/types")
        return { data: { custom_type: { slug: "custom_type", rest_base: "custom-items", rest_namespace: "wp/v2" } } };
      return {
        data: {
          id: 7,
          mime_type: "image/png",
          media_details: { sizes: { small_square: { source_url: "small.png" } } },
          extra_key: { menu_order: 1 },
        },
      };
    },
  });
  assert.deepEqual(await wp.getSiteSettings(), { postsPerPage: 5, useSmilies: false });
  assert.equal((await wp.getRemotePostTypes()).custom_type.restBase, "custom-items");
  const media = await wp.getMedia(7);
  assert.equal(media.mimeType, "image/png");
  assert.equal(media.mediaDetails.sizes.small_square.sourceUrl, "small.png");
  assert.deepEqual(media.extra_key, { menu_order: 1 });
});
