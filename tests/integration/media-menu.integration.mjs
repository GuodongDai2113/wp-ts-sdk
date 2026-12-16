/** 在 jd.local 上显式运行写入测试，所有临时资源均使用唯一标记。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";
import { createWordPress } from "@jellydai/wp-ts-sdk";
import { localSite, baseUrl } from "./jd-local-client.mjs";

const skip = process.env.WP_TS_JD_WRITE !== "1";

/** 构造带长度和校验和的 PNG 数据块。 */
function chunk(name, bytes) {
  const data = Buffer.concat([Buffer.from(name), bytes]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(bytes.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(data));
  return Buffer.concat([size, data, crc]);
}

/** 在内存生成可压缩的 640×480 灰度测试样本，无需上传用户文件。 */
function pngFixture() {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(640);
  header.writeUInt32BE(480, 4);
  header[8] = 8;
  const pixels = Buffer.alloc(641 * 480);
  for (let y = 0; y < 480; y++) pixels.fill(y % 256, 641 * y + 1, 641 * (y + 1));
  return new Blob(
    [
      Buffer.from("89504e470d0a1a0a", "hex"),
      chunk("IHDR", header),
      chunk("IDAT", deflateSync(pixels)),
      chunk("IEND", Buffer.alloc(0)),
    ],
    { type: "image/png" },
  );
}

/** 为每个测试建立独立清理队列，逆序删除，主断言失败时也继续执行清理。 */
async function scenario(t, run) {
  const site = await localSite();
  const wp = createWordPress(site);
  const marker = "wp-ts-" + randomUUID();
  const created = [];
  const errors = [];
  t.diagnostic(marker);
  /** 验证资源上的随机标记，避免误删已有资源。 */
  function owned(route, row) {
    assert.ok(Number.isSafeInteger(row.id) && row.id > 0);
    const label = route === "menus" ? row.name : row.title?.raw;
    assert.ok(
      label?.startsWith(marker) || (row.sourceUrl ?? row.source_url)?.includes(marker) || row.url?.includes(marker),
      "Unverified " + route + "/" + row.id,
    );
  }
  /** 登记新建的临时对象，返回原始响应供测试断言。 */
  function track(route, row) {
    owned(route, row);
    created.push({ route, id: row.id });
    t.diagnostic("created " + route + "/" + row.id);
    return row;
  }
  try {
    await run(wp, marker, track);
  } catch (error) {
    errors.push(error);
  }
  for (const { route, id } of created.reverse()) {
    try {
      /** 删除前确认当前站点对象归属，删除后用相同请求验证 404。 */
      const read = () => site.request({ method: "GET", path: "wp/v2/" + route + "/" + id, query: { context: "edit" } });
      const { data } = await read();
      assert.equal(data.id, id);
      owned(route, data);
      if (route === "menus") {
        assert.deepEqual(data.locations, []);
        const remaining = await wp.getMenuItems({ menus: id, status: "any", context: "edit" });
        assert.equal(remaining.pagination.total, 0, "Refusing to delete a non-empty menu.");
      }
      const result =
        route === "menus"
          ? await wp.deleteMenu(id, true)
          : route === "menu-items"
            ? await wp.deleteMenuItem(id, true)
            : route === "posts"
              ? await wp.deletePost(id, "post", true)
              : await wp.deleteMedia(id, true);
      assert.equal(result.previous.id, id);
      await assert.rejects(read, { status: 404 });
      t.diagnostic("removed " + route + "/" + id);
    } catch (error) {
      errors.push(error);
    }
  }
  for (const error of errors) t.diagnostic(error.stack);
  if (errors.length) throw new AggregateError(errors, "Inspect " + marker);
}

test(
  "Live media operations cover upload, regeneration, editing, association and permanent deletion",
  { skip },
  async (t) => {
    await scenario(t, async (wp, marker, track) => {
      const draft = await wp.createPost({ title: marker, status: "draft" });
      track("posts", draft.restFields);
      const original = track(
        "media",
        await wp.uploadMedia(pngFixture(), marker + ".png", {
          title: marker,
          post: draft.id,
          altText: marker,
          generateSubSizes: false,
          convertFormat: false,
        }),
      );
      const before = await wp.getMedia(original.id, "edit");
      assert.equal(before.post, draft.id);
      assert.equal(before.mimeType, "image/png");
      assert.equal(before.mediaDetails.width, 640);
      assert.equal(before.mediaDetails.height, 480);
      t.diagnostic("missing " + JSON.stringify(before.missingImageSizes));
      assert.ok(before.missingImageSizes.includes("thumbnail"));
      const filled = await wp.createMediaSubsizes(original.id);
      const sizes = Object.keys(filled.mediaDetails.sizes ?? {});
      t.diagnostic("sizes " + sizes.join(","));
      assert.ok(sizes.includes("thumbnail"));
      assert.ok(!filled.missingImageSizes.includes("thumbnail"));
      const updated = await wp.updateMedia(original.id, { post: 0, caption: marker, altText: "" });
      assert.equal(updated.post, null);
      assert.equal(updated.altText, "");
      assert.equal(updated.caption.raw, marker);
      const edited = track(
        "media",
        await wp.editMedia(
          original.id,
          original.sourceUrl,
          [
            { type: "rotate", args: { angle: 90 } },
            { type: "flip", args: { flip: { horizontal: true, vertical: false } } },
            { type: "crop", args: { left: 25, top: 0, width: 50, height: 100 } },
          ],
          { title: marker + "-edit", altText: marker, post: draft.id },
        ),
      );
      const read = await wp.getMedia(edited.id, "edit");
      t.diagnostic("edited " + read.mediaDetails.width + "x" + read.mediaDetails.height);
      assert.equal(read.mediaDetails.width, 240);
      assert.equal(read.mediaDetails.height, 640);
      assert.equal(read.post, draft.id);
      assert.equal(read.editRoot, original.id);
      assert.equal(read.altText, marker);
      assert.equal((await wp.getMedia(original.id, "edit")).mediaDetails.width, 640);
      const rows = await Array.fromAsync(
        wp.iterateMedia({
          include: [original.id, edited.id],
          perPage: 1,
          offset: 1,
          orderBy: "include",
          context: "edit",
        }),
      );
      assert.deepEqual(
        rows.map((x) => x.id),
        [edited.id],
      );
    });
  },
);

test(
  "Live menu operations cover hierarchy, cross-menu validation, pagination, sorting and permanent deletion",
  { skip },
  async (t) => {
    await scenario(t, async (wp, marker, track) => {
      const menu = track("menus", await wp.createMenu({ name: marker + "-a", autoAdd: false }));
      const other = track("menus", await wp.createMenu({ name: marker + "-b", autoAdd: false }));
      const renamed = await wp.updateMenu(menu.id, { description: marker });
      assert.equal(renamed.description, marker);
      assert.deepEqual(renamed.locations, []);
      /** 仅向本次未分配位置的菜单添加带标记的自定义链接。 */
      async function link(menus, order, parent = 0) {
        return track(
          "menu-items",
          await wp.createMenuItem({
            menus,
            type: "custom",
            title: marker + "-" + order,
            url: baseUrl + "/" + marker + "/" + order,
            parent,
            menuOrder: order,
            status: "publish",
          }),
        );
      }
      const root = await link(menu.id, 1);
      const child = await link(menu.id, 2, root.id);
      const otherRoot = await link(other.id, 3);
      assert.equal(child.parent, root.id);
      await assert.rejects(wp.updateMenuItem(root.id, { parent: child.id }), /cycle/);
      await assert.rejects(wp.updateMenuItem(root.id, { menus: other.id, parent: 0 }), /child menu items/);
      await assert.rejects(wp.updateMenuItem(child.id, { parent: otherRoot.id }), /another menu/);
      const rows = await Array.fromAsync(
        wp.iterateMenuItems({ menus: menu.id, order: "desc", orderBy: "menuOrder", perPage: 1 }),
      );
      assert.deepEqual(
        rows.map((x) => x.id),
        [child.id, root.id],
      );
      await wp.updateMenuItem(child.id, { parent: 0, menuOrder: 4, classes: ["sdk-check"], xfn: ["friend"] });
      const updated = await wp.getMenuItem(child.id, "edit");
      assert.equal(updated.parent, 0);
      assert.equal(updated.menuOrder, 4);
      assert.deepEqual(updated.classes, ["sdk-check"]);
      assert.deepEqual(updated.xfn, ["friend"]);
      const selected = await wp.getMenuItems({ menus: menu.id, include: [child.id], orderBy: "include" });
      assert.deepEqual(
        selected.items.map((x) => x.id),
        [child.id],
      );
      const moved = await wp.updateMenuItem(child.id, { menus: other.id, parent: otherRoot.id });
      assert.equal(moved.menus, other.id);
      assert.equal(moved.parent, otherRoot.id);
      await wp.updateMenuItem(child.id, { menus: menu.id, parent: 0 });
    });
  },
);
