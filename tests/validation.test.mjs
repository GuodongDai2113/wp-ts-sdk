import test from "node:test";
import assert from "node:assert/strict";
import { Post, Term, TaxQuery, createWordPressRegistry, postFromRest } from "../dist/index.js";
import { offline, page } from "./offline.mjs";

test("local defaults stay out of partial REST entities", () => {
  const categories = [3];
  const post = new Post({ id: 1, categories });
  categories.push(2);
  assert.deepEqual(post.toObject().categories, [3]);
  assert.equal(post.status, "publish");
  assert.equal(postFromRest({ id: 1 }).status, undefined);
  assert.equal(new Term({ id: 1 }).toObject().count, 0);
});

test("visibility and taxonomy associations are isolated per registry", () => {
  let active = true;
  const registry = createWordPressRegistry(() => () => active);
  registry.registerPostType("Book", { taxonomies: ["genre"], supports: { editor: true } });
  registry.registerTaxonomy("genre", "post");
  assert.ok(registry.registerTaxonomyForObjectType("genre", "book"));
  assert.deepEqual(registry.getObjectTaxonomies("book"), ["genre"]);
  assert.equal(registry.postTypeSupports("book", "autosave"), true);
  assert.ok(registry.getPostTypes().includes("book"));
  assert.ok(registry.getTaxonomies().includes("genre"));
  assert.throws(() => registry.registerPostType("book"), /already registered/);
  assert.equal(createWordPressRegistry().postTypeExists("book"), false);
  active = false;
  assert.equal(registry.getTaxonomy("genre"), undefined);
  assert.deepEqual(registry.getObjectTaxonomies("book"), []);
  assert.equal(registry.postTypeSupports("book", "editor"), false);
});

test("taxonomy clauses preserve grouping and reject duplicate or invalid terms", async () => {
  const { wp, calls } = offline([page([{ id: 2 }])]);
  const category = { taxonomy: "category", terms: ["2", "4"], operator: "AND" };
  const taxQuery = { relation: "OR", clauses: [category, { taxonomy: "post_tag", terms: 5, operator: "NOT IN" }] };
  await wp.getPosts({ taxQuery, author: [1, 2], status: ["publish"] });
  const params = calls[0].url.searchParams;
  assert.equal(params.get("tax_relation"), "OR");
  assert.equal(params.get("categories[operator]"), "AND");
  assert.deepEqual(params.getAll("tags_exclude"), ["5"]);
  await assert.rejects(wp.getPosts({ taxQuery, categories: [2] }), /OR/);
  await assert.rejects(wp.getPosts({ taxQuery: [category, category] }), /Duplicate/);
  for (const patch of [
    { terms: [] },
    { terms: ["x"] },
    { terms: [1, 1] },
    { operator: "BAD" },
    { field: "slug" },
    { includeChildren: 1 },
  ])
    assert.throws(() => new TaxQuery([{ ...category, ...patch }]));
  assert.equal(calls.length, 1);
});

test("post fields enforce publication and hierarchy rules before writes", async () => {
  const { wp, calls } = offline([{ id: 4 }]);
  const date = "2026-01-02 13:00:00";
  for (const patch of [
    { sticky: true, password: "p" },
    { commentStatus: "none" },
    { format: "bad" },
    { date, dateGmt: date },
    { author: 0 },
    { template: 1 },
    { menuOrder: 1 },
  ])
    await assert.rejects(wp.updatePost(4, patch));
  await wp.updatePost(4, { date, sticky: false, featuredMedia: 0, categories: [1], tags: [] });
  assert.equal(calls.length, 1);
  assert.deepEqual(JSON.parse(calls[0].body), {
    date: "2026-01-02T13:00:00",
    sticky: false,
    featured_media: 0,
    categories: [1],
    tags: [],
  });
});

test("mismatched IDs and resource types invalidate otherwise successful responses", async () => {
  const { wp } = offline([{ id: 3 }, { id: 2, type: "page" }, { id: 2, taxonomy: "post_tag" }]);
  await assert.rejects(wp.getPost(2), /Unexpected resource/);
  await assert.rejects(wp.updatePost(2, { title: "A" }), /Unexpected resource/);
  await assert.rejects(wp.getTerm(2), /Unexpected resource/);
});

test("offset iteration advances by window size and respects shrinking totals", async () => {
  const { wp, calls } = offline([page([{ id: 2 }, { id: 3 }], 6, 3), page([{ id: 4 }], 4, 2)]);
  const ids = [];
  for await (const entry of wp.iterateAttachments({ offset: 1, perPage: 2 })) ids.push(entry.id);
  assert.deepEqual(ids, [2, 3, 4]);
  assert.deepEqual(
    calls.map((c) => c.url.searchParams.get("offset")),
    ["1", "3"],
  );
});
