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
      label?.startsWith(marker) || row.source_url?.includes(marker) || row.url?.includes(marker),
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
        const remaining = await wp.get_menu_items({ menus: id, status: "any", context: "edit" });
        assert.equal(remaining.pagination.total, 0, "Refusing to delete a non-empty menu.");
      }
      const result =
        route === "menus"
          ? await wp.delete_menu(id, true)
          : route === "menu-items"
            ? await wp.delete_menu_item(id, true)
            : route === "posts"
              ? await wp.wp_delete_post(id, "post", true)
              : await wp.delete_media(id, true);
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

test("Media 真实上传、补生成、编辑、关联与永久删除", { skip }, async (t) => {
  await scenario(t, async (wp, marker, track) => {
    const draft = await wp.wp_insert_post({ post_title: marker, post_status: "draft" });
    track("posts", draft.rest_fields);
    const original = track(
      "media",
      await wp.upload_media(pngFixture(), marker + ".png", {
        title: marker,
        post: draft.ID,
        alt_text: marker,
        generate_sub_sizes: false,
        convert_format: false,
      }),
    );
    const before = await wp.get_media(original.id, "edit");
    assert.equal(before.post, draft.ID);
    assert.equal(before.mime_type, "image/png");
    assert.equal(before.media_details.width, 640);
    assert.equal(before.media_details.height, 480);
    t.diagnostic("missing " + JSON.stringify(before.missing_image_sizes));
    assert.ok(before.missing_image_sizes.includes("thumbnail"));
    const filled = await wp.create_media_subsizes(original.id);
    const sizes = Object.keys(filled.media_details.sizes ?? {});
    t.diagnostic("sizes " + sizes.join(","));
    assert.ok(sizes.includes("thumbnail"));
    assert.ok(!filled.missing_image_sizes.includes("thumbnail"));
    const updated = await wp.update_media(original.id, { post: 0, caption: marker, alt_text: "" });
    assert.equal(updated.post, null);
    assert.equal(updated.alt_text, "");
    assert.equal(updated.caption.raw, marker);
    const edited = track(
      "media",
      await wp.edit_media(
        original.id,
        original.source_url,
        [
          { type: "rotate", args: { angle: 90 } },
          { type: "flip", args: { flip: { horizontal: true, vertical: false } } },
          { type: "crop", args: { left: 25, top: 0, width: 50, height: 100 } },
        ],
        { title: marker + "-edit", alt_text: marker, post: draft.ID },
      ),
    );
    const read = await wp.get_media(edited.id, "edit");
    t.diagnostic("edited " + read.media_details.width + "x" + read.media_details.height);
    assert.equal(read.media_details.width, 240);
    assert.equal(read.media_details.height, 640);
    assert.equal(read.post, draft.ID);
    assert.equal(read.edit_root, original.id);
    assert.equal(read.alt_text, marker);
    assert.equal((await wp.get_media(original.id, "edit")).media_details.width, 640);
    const rows = await Array.fromAsync(
      wp.iterate_media({
        include: [original.id, edited.id],
        per_page: 1,
        offset: 1,
        orderby: "include",
        context: "edit",
      }),
    );
    assert.deepEqual(
      rows.map((x) => x.id),
      [edited.id],
    );
  });
});

test("Menu 独立菜单、层级、跨菜单校验、分页排序与永久删除", { skip }, async (t) => {
  await scenario(t, async (wp, marker, track) => {
    const menu = track("menus", await wp.create_menu({ name: marker + "-a", auto_add: false }));
    const other = track("menus", await wp.create_menu({ name: marker + "-b", auto_add: false }));
    const renamed = await wp.update_menu(menu.id, { description: marker });
    assert.equal(renamed.description, marker);
    assert.deepEqual(renamed.locations, []);
    /** 仅向本次未分配位置的菜单添加带标记的自定义链接。 */
    async function link(menus, order, parent = 0) {
      return track(
        "menu-items",
        await wp.create_menu_item({
          menus,
          type: "custom",
          title: marker + "-" + order,
          url: baseUrl + "/" + marker + "/" + order,
          parent,
          menu_order: order,
          status: "publish",
        }),
      );
    }
    const root = await link(menu.id, 1);
    const child = await link(menu.id, 2, root.id);
    const otherRoot = await link(other.id, 3);
    assert.equal(child.parent, root.id);
    await assert.rejects(wp.update_menu_item(root.id, { parent: child.id }), /cycle/);
    await assert.rejects(wp.update_menu_item(root.id, { menus: other.id, parent: 0 }), /child menu items/);
    await assert.rejects(wp.update_menu_item(child.id, { parent: otherRoot.id }), /another menu/);
    const rows = await Array.fromAsync(
      wp.iterate_menu_items({ menus: menu.id, order: "desc", orderby: "menu_order", per_page: 1 }),
    );
    assert.deepEqual(
      rows.map((x) => x.id),
      [child.id, root.id],
    );
    await wp.update_menu_item(child.id, { parent: 0, menu_order: 4, classes: ["sdk-check"], xfn: ["friend"] });
    const updated = await wp.get_menu_item(child.id, "edit");
    assert.equal(updated.parent, 0);
    assert.equal(updated.menu_order, 4);
    assert.deepEqual(updated.classes, ["sdk-check"]);
    assert.deepEqual(updated.xfn, ["friend"]);
    const selected = await wp.get_menu_items({ menus: menu.id, include: [child.id], orderby: "include" });
    assert.deepEqual(
      selected.items.map((x) => x.id),
      [child.id],
    );
    const moved = await wp.update_menu_item(child.id, { menus: other.id, parent: otherRoot.id });
    assert.equal(moved.menus, other.id);
    assert.equal(moved.parent, otherRoot.id);
    await wp.update_menu_item(child.id, { menus: menu.id, parent: 0 });
  });
});
