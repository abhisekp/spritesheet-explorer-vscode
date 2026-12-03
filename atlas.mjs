import { XMLParser, XMLValidator } from "fast-xml-parser";
import { loadAll, JSON_SCHEMA } from "js-yaml";

const numbers = (value) =>
  String(value ?? "")
    .match(/-?\d+(?:\.\d+)?/g)
    ?.map(Number) || [];
const list = (x) => (Array.isArray(x) ? x : x == null ? [] : [x]);
const truth = (x) => x === true || x === "true";
export const groupName = (name) =>
  name.includes("/")
    ? name.slice(0, name.lastIndexOf("/"))
    : name.replace(/\.[^.]+$/, "").match(/^[A-Za-z]+/)?.[0] || "Frames";
export function normalize(raw) {
  const num = (v, fallback) => (v === undefined ? fallback : Number(v));
  const x = Number(raw.x),
    y = Number(raw.y),
    w = Number(raw.w ?? raw.width),
    h = Number(raw.h ?? raw.height);
  const rotated = truth(raw.rotated),
    cw = rotated ? h : w,
    ch = rotated ? w : h;
  const f = {
    name: String(raw.name || "").trim(),
    x,
    y,
    w,
    h,
    rotated,
    dx: num(raw.dx, 0),
    dy: num(raw.dy, 0),
    sw: num(raw.sw, cw),
    sh: num(raw.sh, ch),
    page: String(raw.page || ""),
    pivot: raw.pivot ?? null,
  };
  if (
    !f.name ||
    ![x, y, w, h, f.dx, f.dy, f.sw, f.sh].every(Number.isSafeInteger) ||
    Math.min(x, y, f.dx, f.dy) < 0 ||
    Math.min(w, h, f.sw, f.sh) < 1 ||
    Math.max(f.sw, f.sh) > 16384 ||
    f.sw * f.sh > 32000000 ||
    f.dx + cw > f.sw ||
    f.dy + ch > f.sh
  )
    throw Error("Invalid frame geometry for " + (f.name || "unnamed sprite"));
  return f;
}
function jsonFrames(doc, inherited = "") {
  if (Array.isArray(doc.textures))
    return doc.textures.flatMap((t) => jsonFrames(t, t.image || t.meta?.image));
  const data = doc.frames ?? doc.sprites ?? (Array.isArray(doc) ? doc : null);
  if (!data) throw Error("No frames in metadata");
  return Object.entries(data).map(([key, v]) => {
    const r = v.frame ?? v.rect ?? v,
      src = v.sourceSize ?? {},
      pos = v.spriteSourceSize ?? {};
    return normalize({
      ...v,
      ...r,
      name: v.filename ?? v.name ?? key,
      page: v.page ?? doc.meta?.image ?? doc.image ?? inherited,
      dx: v.dx ?? pos.x,
      dy: v.dy ?? pos.y,
      sw: v.sw ?? src.w,
      sh: v.sh ?? src.h,
    });
  });
}
function plistValue(node) {
  const [tag] = Object.keys(node).filter((k) => k !== ":@");
  const kids = node[tag];
  if (tag === "dict") {
    const d = Object.create(null);
    for (let i = 0; i < kids.length; i += 2)
      d[plistValue(kids[i])] = plistValue(kids[i + 1]);
    return d;
  }
  if (tag === "array") return kids.map(plistValue);
  if (tag === "true" || tag === "false") return tag === "true";
  return String(kids?.[0]?.["#text"] ?? "");
}
function xmlFrames(s) {
  if (/<!ENTITY/i.test(s) || XMLValidator.validate(s) !== true)
    throw Error("Invalid XML");
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "",
    processEntities: false,
  });
  const root = parser.parse(s);
  if (root.plist) {
    const tree = new XMLParser({
      preserveOrder: true,
      processEntities: false,
      parseTagValue: false,
    }).parse(s);
    const d = plistValue(tree.find((v) => v.plist).plist.find((v) => v.dict));
    return Object.entries(d.frames ?? {}).map(([name, r]) => {
      const [x, y, w, h] = numbers(r.textureRect ?? r.frame),
        [sw, sh] = numbers(r.spriteSourceSize ?? r.sourceSize),
        offset = numbers(r.spriteOffset ?? r.offset),
        rotated = truth(r.textureRotated ?? r.rotated);
      return normalize({
        name,
        x,
        y,
        w: rotated ? h : w,
        h: rotated ? w : h,
        rotated,
        sw,
        sh,
        dx: sw ? Math.round((sw - w) / 2 + (offset[0] || 0)) : 0,
        dy: sh ? Math.round((sh - h) / 2 - (offset[1] || 0)) : 0,
        page: d.metadata?.textureFileName,
      });
    });
  }
  const d = root.TextureAtlas;
  if (!d) throw Error("Expected TextureAtlas or plist");
  return list(d.SubTexture).map((v) =>
    normalize({
      ...v,
      w: v.width,
      h: v.height,
      sw: v.frameWidth,
      sh: v.frameHeight,
      dx: -Number(v.frameX || 0),
      dy: -Number(v.frameY || 0),
      page: d.imagePath,
    }),
  );
}
function spineFrames(s) {
  let page = "",
    region = "",
    fields = {},
    afterBlank = true;
  const frames = [];
  function flush() {
    if (!region) return;
    const a = numbers(fields.bounds),
      [x, y] = a.length ? a : numbers(fields.xy),
      [w, h] = a.length ? a.slice(2) : numbers(fields.size),
      rotated = /^(true|90)$/.test(fields.rotate || "");
    const off = numbers(fields.offsets ?? fields.offset),
      orig = off.length === 4 ? off.slice(2) : numbers(fields.orig);
    frames.push(
      normalize({
        name: region,
        page,
        x,
        y,
        w: rotated ? h : w,
        h: rotated ? w : h,
        rotated,
        sw: orig[0] || w,
        sh: orig[1] || h,
        dx: off[0] || 0,
        dy: (orig[1] || h) - h - (off[1] || 0),
      }),
    );
  }
  for (const line of s.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) {
      afterBlank = true;
      continue;
    }
    if (!t.includes(":")) {
      flush();
      fields = {};
      if (afterBlank) {
        page = t;
        region = "";
      } else region = t;
      afterBlank = false;
      continue;
    }
    const k = t.indexOf(":");
    fields[t.slice(0, k)] = t.slice(k + 1).trim();
    afterBlank = false;
  }
  flush();
  return frames;
}
function cssFrames(s) {
  const out = [];
  for (const m of s.matchAll(/([^{}]+)\{([^{}]+)\}/g)) {
    const css = m[2],
      rule = (k) =>
        css.match(new RegExp("(?:^|;)\\s*" + k + "\\s*:\\s*([^;]+)", "i"))?.[1];
    const pos = numbers(
      rule("background-position") ??
        rule("background")?.replace(/url\([^)]*\)/g, ""),
    );
    const width = numbers(rule("width"))[0],
      height = numbers(rule("height"))[0];
    if (!width || !height || pos.length < 2) continue;
    const page = css.match(/url\(\s*['"]?([^)'"]+)/)?.[1] || "";
    for (const selector of m[1].trim().split(",")) {
      const name = selector.trim().match(/\.([\w-]+)(?:\s*)$/)?.[1];
      if (name)
        out.push(
          normalize({
            name,
            x: -pos[0],
            y: -pos[1],
            w: width,
            h: height,
            page,
          }),
        );
    }
  }
  return out;
}
function yamlFrames(s, height) {
  const docs = loadAll(
    s
      .replace(/^%TAG.*$|^%YAML.*$/gm, "")
      .replace(/^--- !u!\d+ &-?\d+/gm, "---"),
    undefined,
    { schema: JSON_SCHEMA },
  );
  const out = [];
  for (const d of docs) {
    if (!d) continue;
    const u = d.TextureImporter?.spriteSheet?.sprites;
    if (u) {
      for (const v of u) {
        const r = v.rect;
        out.push(
          normalize({
            name: v.name,
            x: r.x,
            y: height - r.y - r.height,
            w: r.width,
            h: r.height,
            pivot: v.pivot,
          }),
        );
      }
      continue;
    }
    const packed = d.SpriteAtlas;
    if (packed) {
      const names = packed.m_PackedSpriteNamesToIndex || [],
        render = packed.m_RenderDataMap || [];
      for (const [i, entry] of Object.values(render).entries()) {
        const v = entry.second ?? entry,
          r = v.textureRect;
        if (!r) continue;
        out.push(
          normalize({
            name: names[i] || "sprite_" + i,
            x: r.x,
            y: height - r.y - r.height,
            w: r.width,
            h: r.height,
          }),
        );
      }
      continue;
    }
    out.push(...jsonFrames(d));
  }
  return out;
}
export function parseAtlas(text, filename = "sheet.xml", height = 0) {
  if (typeof text !== "string" || text.length > 8000000)
    throw Error("Metadata exceeds 8 MB");
  const s = text.replace(/^\uFEFF/, "").trim(),
    ext = filename.toLowerCase().split(".").pop();
  let out;
  if (s.startsWith("<")) out = xmlFrames(s);
  else if (/^[{[]/.test(s)) out = jsonFrames(JSON.parse(s));
  else if (ext === "css") out = cssFrames(s);
  else if (
    ["yaml", "yml", "meta", "spriteatlas", "spriteatlasv2"].includes(ext)
  )
    out = yamlFrames(s, height);
  else out = spineFrames(s);
  if (!out.length || out.length > 50000)
    throw Error("Expected 1–50,000 frames. Check your metadata format.");
  return out;
}
export function gridFrames(
  width,
  height,
  cw,
  ch,
  ox = 0,
  oy = 0,
  gx = 0,
  gy = 0,
) {
  if (
    ![width, height, cw, ch, ox, oy, gx, gy].every(Number.isSafeInteger) ||
    Math.min(cw, ch) < 1 ||
    Math.min(ox, oy, gx, gy) < 0
  )
    throw Error(
      "Grid sizes must be positive and offsets and gaps nonnegative.",
    );
  const out = [];
  for (let y = oy; y + ch <= height; y += ch + gy)
    for (let x = ox; x + cw <= width; x += cw + gx) {
      if (out.length >= 50000) throw Error("Grid exceeds 50,000 frames");
      out.push(
        normalize({
          name: "frame_" + String(out.length + 1).padStart(3, "0") + ".png",
          x,
          y,
          w: cw,
          h: ch,
        }),
      );
    }
  if (!out.length) throw Error("No complete cells fit");
  return out;
}
export function hitTest(frames, x, y) {
  return frames.findLastIndex(
    (f) => x >= f.x && y >= f.y && x < f.x + f.w && y < f.y + f.h,
  );
}
