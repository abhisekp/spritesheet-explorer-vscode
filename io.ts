import { saveBlob } from "./bridge";
import { parseAtlas, normalize } from "./atlas.mjs";
import type { Frame, Sheet } from "./types";
export type SavedPage = {
  name: string;
  blob: Blob;
  frames: Frame[];
  metadata: Frame[];
};
export async function imagePage(name: string, blob: Blob): Promise<Sheet> {
  const url = URL.createObjectURL(blob),
    image = new Image();
  image.src = url;
  try {
    await image.decode();
    if (image.width * image.height > 32000000)
      throw Error("Image exceeds 32 megapixels");
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
  return {
    name,
    url,
    image,
    width: image.naturalWidth,
    height: image.naturalHeight,
    frames: [],
    metadata: [],
  };
}
export function checkFrames(page: Sheet, frames: Frame[]) {
  const bad = frames.find(
    (f) => f.x + f.w > page.width || f.y + f.h > page.height,
  );
  if (bad) throw Error(bad.name + " falls outside " + page.name);
}
export async function readFiles(files: File[]) {
  const images = files.filter(
    (f) =>
      /^image\//.test(f.type) || /\.(png|webp|jpe?g|gif|bmp)$/i.test(f.name),
  );
  if (!images.length)
    throw Error("Choose a sheet image together with its optional atlas file.");
  const pages: Sheet[] = [];
  try {
    for (const file of images) pages.push(await imagePage(file.name, file));
    const configs = files.filter((f) => !images.includes(f));
    for (const cfg of configs) {
      const text = await cfg.text();
      const stem = (n: string) =>
        n
          .toLowerCase()
          .split(/[\\/]/)
          .pop()!
          .replace(/\.[^.]+$/, "")
          .replace(/\(\d+\)$/, "");
      const candidate =
        pages.find((p) => stem(p.name) === stem(cfg.name)) ??
        (pages.length === 1 ? pages[0] : undefined);
      for (const frame of parseAtlas(text, cfg.name, candidate?.height ?? 0)) {
        const explicit = pages.find((p) => stem(p.name) === stem(frame.page));
        const page =
          explicit ??
          (!frame.page || pages.length === 1 ? candidate : undefined);
        if (!page)
          throw Error("Add the matching sheet for " + (frame.page || cfg.name));
        page.frames.push(frame);
      }
    }
    for (const page of pages) {
      checkFrames(page, page.frames);
      page.metadata = page.frames.slice();
    }
    return { pages, blobs: images as Blob[] };
  } catch (e) {
    pages.forEach((p) => URL.revokeObjectURL(p.url));
    throw e;
  }
}
export function pixels(page: Sheet, f: Frame) {
  const c = document.createElement("canvas");
  c.width = f.sw;
  c.height = f.sh;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  ctx.translate(f.dx, f.dy);
  if (f.rotated) {
    ctx.translate(0, f.w);
    ctx.rotate(-Math.PI / 2);
  }
  ctx.drawImage(page.image, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
  return c;
}
export function detect(page: Sheet) {
  const c = document.createElement("canvas");
  c.width = page.width;
  c.height = page.height;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(page.image, 0, 0);
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  const n = c.width * c.height,
    queue = new Uint32Array(n),
    out: Frame[] = [];
  function enqueue(i: number, tail: number) {
    if (data[4 * i + 3] === 0) return tail;
    data[4 * i + 3] = 0;
    queue[tail] = i;
    return tail + 1;
  }
  for (let i = 0; i < n; i++) {
    if (!data[i * 4 + 3]) continue;
    let head = 0,
      tail = enqueue(i, 0),
      x1 = c.width,
      x2 = 0,
      y1 = c.height,
      y2 = 0;
    while (head < tail) {
      const p = queue[head++],
        x = p % c.width,
        y = Math.floor(p / c.width);
      x1 = Math.min(x1, x);
      x2 = Math.max(x2, x);
      y1 = Math.min(y1, y);
      y2 = Math.max(y2, y);
      if (x > 0) tail = enqueue(p - 1, tail);
      if (x + 1 < c.width) tail = enqueue(p + 1, tail);
      if (y > 0) tail = enqueue(p - c.width, tail);
      if (y + 1 < c.height) tail = enqueue(p + c.width, tail);
    }
    if (out.length === 50000) throw Error("More than 50,000 regions detected");
    out.push(
      normalize({
        name: "region_" + String(out.length + 1).padStart(3, "0") + ".png",
        x: x1,
        y: y1,
        w: x2 - x1 + 1,
        h: y2 - y1 + 1,
      }),
    );
  }
  if (!out.length) throw Error("This image is fully transparent");
  return out;
}
function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("spritesheet-explorer", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("workspace");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
export async function restore(): Promise<SavedPage[] | undefined> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const r = d.transaction("workspace").objectStore("workspace").get("pages");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.transaction!.oncomplete = () => d.close();
  });
}
export async function persist(pages: Sheet[], blobs: Blob[]) {
  const d = await db();
  await new Promise<void>((resolve, reject) => {
    const tx = d.transaction("workspace", "readwrite");
    tx.objectStore("workspace").put(
      pages.map((p, i) => ({
        name: p.name,
        blob: blobs[i],
        frames: p.frames,
        metadata: p.metadata,
      })),
      "pages",
    );
    tx.oncomplete = () => {
      d.close();
      resolve();
    };
    tx.onerror = tx.onabort = () => {
      d.close();
      reject(tx.error);
    };
  });
}
export const download = saveBlob;
export function png(page: Sheet, f: Frame): Promise<Blob> {
  return new Promise((resolve, reject) =>
    pixels(page, f).toBlob((b) =>
      b ? resolve(b) : reject(Error("PNG encoding failed")),
    ),
  );
}
export function manifest(pages: Sheet[]) {
  return JSON.stringify(
    {
      textures: pages.map((p) => ({
        image: p.name,
        frames: p.frames.map((f) => ({ ...f, page: p.name })),
      })),
    },
    null,
    2,
  );
}
const crcTable = Array.from({ length: 256 }, (_, i) => {
  for (let j = 0; j < 8; j++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
  return i >>> 0;
});
export async function zip(files: { name: string; blob: Blob }[]) {
  const chunks: BlobPart[] = [],
    directory: BlobPart[] = [];
  let pos = 0,
    dirLen = 0;
  const header = (size: number) => {
    const buf = new ArrayBuffer(size);
    return { buf, d: new DataView(buf) };
  };
  for (const file of files) {
    const data = new Uint8Array(await file.blob.arrayBuffer()),
      name = new TextEncoder().encode(file.name);
    let crc = 0xffffffff;
    for (const b of data) crc = (crc >>> 8) ^ crcTable[(crc ^ b) & 255];
    crc = (crc ^ 0xffffffff) >>> 0;
    const l = header(30),
      c = header(46);
    l.d.setUint32(0, 0x04034b50, true);
    c.d.setUint32(0, 0x02014b50, true);
    c.d.setUint16(4, 20, true);
    for (const [v, o] of [
      [l.d, 0],
      [c.d, 2],
    ] as const) {
      v.setUint16(o + 4, 20, true);
      v.setUint16(o + 6, 0x800, true);
      v.setUint32(o + 14, crc, true);
      v.setUint32(o + 18, data.length, true);
      v.setUint32(o + 22, data.length, true);
      v.setUint16(o + 26, name.length, true);
    }
    c.d.setUint32(42, pos, true);
    chunks.push(l.buf, name, data);
    directory.push(c.buf, name);
    pos += 30 + name.length + data.length;
    dirLen += 46 + name.length;
  }
  const end = header(22);
  end.d.setUint32(0, 0x06054b50, true);
  end.d.setUint16(8, files.length, true);
  end.d.setUint16(10, files.length, true);
  end.d.setUint32(12, dirLen, true);
  end.d.setUint32(16, pos, true);
  return new Blob([...chunks, ...directory, end.buf], {
    type: "application/zip",
  });
}
async function* spriteFiles(pages: Sheet[], folders: boolean) {
  const used = new Set<string>();
  for (const [pi, p] of pages.entries())
    for (const [i, f] of p.frames.entries()) {
      const stem =
        f.name.replace(/\.[^.]+$/, "").replace(/[^\p{L}\p{N}_.-]/gu, "_") ||
        "sprite";
      let name =
        (pages.length > 1 ? "sheet-" + (pi + 1) + (folders ? "/" : "-") : "") + stem + ".png";
      while (used.has(name)) name = name.replace(/\.png$/, "_" + i + ".png");
      used.add(name);
      yield { name, blob: await png(p, f) };
    }
}
export async function exportZip(pages: Sheet[]) {
  const files = [{ name: "frames.json", blob: new Blob([manifest(pages)], { type: "application/json" }) }];
  for await (const file of spriteFiles(pages, true)) files.push(file);
  download(await zip(files), "sprites.zip");
}
