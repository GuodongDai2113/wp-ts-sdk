import test from "node:test";
import assert from "node:assert/strict";
import { Post, Term, postFromRest, termFromRest } from "../dist/index.js";
import { offline, page } from "./offline.mjs";

const row = { id: 4, title: { raw: "Original", rendered: "HTML" }, categories: [1], tags: [] };

const term = { id: 2, name: "History" };

test("models preserve empty fields and reject invalid identities", () => {
  const post = postFromRest(row);
  assert.ok(post instanceof Post);
  assert.equal(post.title, "Original");
  assert.deepEqual(post.taxonomies, { category: [1], post_tag: [] });
  assert.equal(postFromRest({ id: 2, title: { rendered: "HTML" } }).title, "HTML");
  assert.equal(postFromRest({ id: 2 }).tags, undefined);
  assert.throws(() => postFromRest({ ...row, tags: [0] }), /positive integer/);
  assert.throws(() => termFromRest({ id: -1 }), /positive integer/);
});

test("custom taxonomy routes map both query and result", async () => {
  const { wp, calls } = offline([page([{ id: 4, book_genres: [2] }]), page([term])]);
  wp.registerPostType("book", { showInRest: true, restBase: "books" });
  wp.registerTaxonomy("genre", "book", { showInRest: true, restBase: "book_genres" });
  const result = await wp.queryPosts({
    type: "book",
    orderBy: "date",
    order: "desc",
    taxQuery: [{ taxonomy: "genre", terms: [2] }],
  });
  assert.equal(result.postCount, 1);
  assert.deepEqual(result.posts[0].taxonomies, { genre: [2] });
  assert.equal(calls[0].url.pathname, "/blog/wp-json/wp/v2/books");
  assert.match(decodeURIComponent(calls[0].url.search), /book_genres.*=2/);
  const terms = await wp.queryTerms({ taxonomy: "genre", hideEmpty: false });
  assert.equal(terms.foundTerms, 1);
  assert.ok(terms.terms[0] instanceof Term);
  assert.equal(terms.terms[0].taxonomy, "genre");
  assert.equal(calls[1].url.searchParams.get("hide_empty"), "false");
});

test("iteration snapshots filters and advances only on demand", async () => {
  const { wp, calls } = offline([page([row], 2, 2), page([{ id: 5 }], 2, 2), page([term], 2, 2)]);
  const filters = { perPage: 1, search: "A" };
  const posts = wp.iteratePosts(filters);
  filters.search = "B";
  assert.equal(calls.length, 0);
  assert.equal((await posts.next()).value.id, 4);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.searchParams.get("search"), "A");
  assert.equal((await posts.next()).value.id, 5);
  assert.equal(calls[1].url.searchParams.get("page"), "2");
  assert.ok((await posts.next()).done);
  for await (const item of wp.iterateTerms({ perPage: 1 })) {
    assert.equal(item.name, term.name);
    break;
  }
  assert.equal(calls.length, 3);
});

test("writes encode fields, distinguish trash from permanent deletion and check receipts", async () => {
  const receipt = { deleted: true, previous: term };
  const { wp, calls } = offline([
    row,
    row,
    term,
    { id: 3, parent: 0 },
    term,
    { ...row, status: "trash" },
    receipt,
    receipt,
  ]);
  assert.equal((await wp.createPost({ title: "Original", status: "draft" })).id, 4);
  await wp.updatePost(4, { featuredMedia: 9 });
  assert.deepEqual(JSON.parse(calls[1].body), { featured_media: 9 });
  await wp.createTerm({ taxonomy: "category", name: term.name });
  await wp.updateTerm(2, { taxonomy: "category", parent: 3 });
  assert.deepEqual(JSON.parse(calls[4].body), { parent: 3 });
  assert.equal((await wp.deletePost(4)).id, 4);
  assert.deepEqual(await wp.deleteTerm(2), receipt);
  assert.equal(calls[6].url.searchParams.get("force"), "true");
  await assert.rejects(wp.deletePost(4, "post", true), /confirmed/);
});

test("page helpers use the page endpoint and hierarchical fields", async () => {
  const { wp, calls } = offline([row, page([row]), { id: 2, parent: 0 }, row, row, { ...row, status: "trash" }]);
  assert.equal((await wp.getPage(4)).type, "page");
  assert.equal((await wp.getPages({ parent: 2 })).items[0].id, 4);
  await wp.createPage({ title: "A", parent: 2 });
  await wp.updatePage(4, { menuOrder: 3 });
  await wp.deletePage(4);
  assert.deepEqual(JSON.parse(calls[4].body), { menu_order: 3 });
  assert.ok(calls.every((c) => c.url.pathname.includes("/pages")));
});

test("meta reads preserve falsy values and deletion resets only the selected key", async () => {
  const { wp, calls } = offline([{ id: 4, meta: { score: 0 } }, { id: 2, meta: [] }, row, term]);
  assert.equal(await wp.getPostMeta(4, "score"), 0);
  assert.deepEqual(await wp.getTermMeta(2), {});
  await wp.updatePostMeta(4, "my_key", false);
  await wp.deleteTermMeta(2, "my_key");
  assert.deepEqual(JSON.parse(calls[2].body), { meta: { my_key: false } });
  assert.deepEqual(JSON.parse(calls[3].body), { meta: { my_key: null } });
});

test("invalid filters and writes never reach transport", async () => {
  const { wp, calls } = offline();
  for (const query of [
    { perPage: 101 },
    { order: "bad" },
    { type: "missing" },
    { taxQuery: [{ taxonomy: "category", terms: [0] }] },
  ])
    await assert.rejects(wp.getPosts(query));
  assert.throws(() => wp.iterateTerms({ page: 1, offset: 2 }));
  await assert.rejects(wp.updatePost(0, { title: "A" }));
  await assert.rejects(wp.createTerm({ taxonomy: "post_tag", parent: 2, name: "x" }));
  assert.equal(calls.length, 0);
});

test("parent cycles abort before mutation", async () => {
  const { wp, calls } = offline([{ id: 2, parent: 4 }]);
  await assert.rejects(wp.updatePage(4, { parent: 2 }), /cycle/);
  assert.deepEqual(
    calls.map((c) => c.method),
    ["GET"],
  );
});
