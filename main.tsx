import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  FolderOpen,
  Sun,
  Moon,
  Search,
  ChevronDown,
  ChevronRight,
  Folder,
  Copy,
  Check,
  Film,
  Download,
  SlidersHorizontal,
  X,
  Layers,
  Image as ImageIcon,
  PanelLeft,
  FileJson,
  Scissors,
  SquareDashed,
} from "lucide-react";
import { groupName, gridFrames, normalize } from "./atlas.mjs";
import {
  readFiles,
  download,
  manifest,
  png,
  exportZip,
  detect,
  checkFrames,
} from "./io";
import type { Frame, Sheet } from "./types";
import { Stage } from "./Stage";
import { Animation, Thumb } from "./components";
import "./style.css";
import { host } from "./bridge";
type Session = { pages: Sheet[]; blobs: Blob[] };
function App() {
  const [session, load] = useState<Session>({ pages: [], blobs: [] }),
    [pi, pageIndex] = useState(0),
    [id, select] = useState(0);
  const [theme, setTheme] = useState(
      () => localStorage.getItem("sprite-theme") || "dark",
    ),
    [query, search] = useState(""),
    [collapsed, collapse] = useState<Set<string>>(new Set()),
    [drawer, showDrawer] = useState(true);
  const [seq, sequence] = useState<number[]>([]),
    [anim, animate] = useState(false),
    [previewStart, startPreview] = useState({ version: 0, autoPlay: false }),
    [manual, draw] = useState(false),
    [dialog, modal] = useState(""),
    [notice, say] = useState(""),
    [busy, working] = useState(false),
    [copied, setCopied] = useState("");
  const [grid, setGrid] = useState([32, 32, 0, 0, 0, 0]),
    [reveal, setReveal] = useState(0);
  const picker = useRef<HTMLInputElement>(null),
    row = useRef<HTMLButtonElement>(null),
    tree = useRef<HTMLDivElement>(null),
    loadID = useRef(0),
    cached = useRef<Promise<void>>(Promise.resolve());
  const sheet = session.pages[pi],
    frame = sheet?.frames[id];
  const groups = useMemo(() => {
    const result = new Map<string, number[]>();
    sheet?.frames.forEach((f, i) => {
      if (f.name.toLowerCase().includes(query.toLowerCase())) {
        const g = groupName(f.name);
        if (!result.has(g)) result.set(g, []);
        result.get(g)!.push(i);
      }
    });
    return result;
  }, [sheet, query]);
  function reset() {
    pageIndex(0);
    select(0);
    sequence([]);
    animate(false);
    draw(false);
    search("");
    collapse(new Set());
    modal("");
  }
  function install(s: Session) {
    reset();
    load(s);
    setReveal((n) => n + 1);
  }
  useEffect(() => {
    function receive({ data }: MessageEvent) {
      if (data?.type === "copied") setCopied(data.name);
      if (data?.type === "files") {
        const files = data.entries.map(({ name, mime, base64 }: {
          name: string; mime: string; base64: string;
        }) => new File([Uint8Array.from(atob(base64), char => char.charCodeAt(0))], name, { type: mime }));
        void openFiles(files);
      }
    }
    window.addEventListener("message", receive);
    host.postMessage({ type: "ready" });
    return () => window.removeEventListener("message", receive);
  }, []);
  useEffect(() => {
    const urls = session.pages.map((p) => p.url);
    return () => urls.forEach(URL.revokeObjectURL);
  }, [session.blobs]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("sprite-theme", theme);
  }, [theme]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => say(""), 5000);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(""), 1400);
    return () => clearTimeout(t);
  }, [copied]);
  useEffect(() => {
    const t = tree.current,
      r = row.current;
    if (!t || !r) return;
    const a = r.getBoundingClientRect(),
      b = t.getBoundingClientRect();
    if (a.top < b.top || a.bottom > b.bottom)
      t.scrollTop += a.top - b.top - t.clientHeight / 2 + a.height / 2;
  }, [reveal, sheet, drawer]);
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (dialog) modal("");
        else animate(false);
      }
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [dialog]);
  async function openFiles(files: File[]) {
    if (!files.length) return;
    const token = ++loadID.current;
    working(true);
    try {
      const s = await readFiles(files);
      if (token !== loadID.current) {
        s.pages.forEach((p) => URL.revokeObjectURL(p.url));
        return;
      }
      install(s);
        say(
        "Opened " +
          s.pages.length +
          " sheet" +
          (s.pages.length === 1 ? "" : "s"),
      );
      if (!s.pages[0].frames.length) modal("Slice sheet");
    } catch (e) {
      say((e as Error).message);
    } finally {
      if (token === loadID.current) working(false);
    }
  }
  function updatePages(pages: Sheet[], next = 0, clear = true) {
    const s = { ...session, pages };
    load(s);
    select(next);
    if (clear) {
      sequence([]);
      animate(false);
    }
    modal("");
    setReveal((n) => n + 1);
  }
  function update(frames: Frame[], next = 0, clear = true) {
    checkFrames(sheet, frames);
    updatePages(session.pages.map((p, i) => i === pi ? { ...p, frames } : p), next, clear);
  }
  function applyGrid(all: boolean) {
    const [cw, ch, ox, oy, gx, gy] = grid;
    const pages = session.pages.map((p, i) => {
      if (!all && i !== pi) return p;
      try {
        return { ...p, frames: gridFrames(p.width, p.height, cw, ch, ox, oy, gx, gy) };
      } catch (error) {
        throw Error(p.name + ": " + (error as Error).message);
      }
    });
    updatePages(pages);
  }
  function choose(i: number) {
    select(i);
    showDrawer(true);
    search("");
    collapse((old) => {
      const n = new Set(old);
      n.delete(groupName(sheet.frames[i].name));
      return n;
    });
    setReveal((n) => n + 1);
  }
  function copy(name: string) {
    host.postMessage({ type: "copy", name });
  }
  function toggle(i: number) {
    sequence((previous) =>
      previous.includes(i) ? previous.filter((n) => n !== i) : [...previous, i],
    );
  }
  async function action(fn: () => unknown) {
    working(true);
    try {
      await fn();
    } catch (e) {
      say((e as Error).message);
    } finally {
      working(false);
    }
  }
  function beginAnim() {
    startPreview(({version}) => ({version: version + 1, autoPlay: false}));
    animate(true);
    if (!seq.length && frame) sequence([id]);
  }
  const modalRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (dialog && !modalRef.current?.open) modalRef.current?.showModal();
    else if (!dialog && modalRef.current?.open) modalRef.current.close();
  }, [dialog]);
  return (
    <main
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        openFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <header>
        <div className="brand">
          <img src={document.querySelector<HTMLMetaElement>('meta[name="explorer-logo"]')?.content} alt="" />
          <h1>Spritesheet Explorer</h1>
        </div>
        <div className="actions">
          <button
            className="icon"
            title={
              "Switch to " + (theme === "dark" ? "light" : "dark") + " theme"
            }
            aria-label="Switch theme"
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          >
            {theme === "dark" ? <Sun /> : <Moon />}
          </button>
          <span className="divider" />
          <button
            className="primary"
            disabled={busy}
            onClick={() => host.postMessage({ type: "open" })}
          >
            <FolderOpen />
            <span>Open atlas</span>
          </button>
          <button
            className="folderPick"
            aria-label="Open atlas folder"
            title="Open atlas folder"
            onClick={() => host.postMessage({ type: "open", folder: true })}
          >
            <Folder />
          </button>
        </div>
      </header>
      {sheet ? (
        <div className={"workspace " + (drawer ? "" : "folded")}>
          <aside className="sidebar">
            <div className="sideTitle">
              <h2>
                <Layers />
                Sprite tree
              </h2>
              <span className="count">{sheet.frames.length}</span>
              <button
                className="mobileOnly"
                aria-label="Collapse sprite tree"
                onClick={() => showDrawer(false)}
              >
                <ChevronDown />
              </button>
            </div>
            <label className="search">
              <Search />
              <input
                aria-label="Find a sprite"
                placeholder="Find a sprite…"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              {query && (
                <button aria-label="Clear search" onClick={() => search("")}>
                  <X />
                </button>
              )}
            </label>
            <div className="rootName">
              <ImageIcon />
              {sheet.name}
            </div>
            <div ref={tree} className="tree" aria-label="Sprite filenames">
              {Array.from(groups).map(([g, ids]) => {
                const open = !!query || !collapsed.has(g);
                return (
                  <div key={g}>
                    <div className="group">
                      <button
                        aria-expanded={open}
                        onClick={() =>
                          collapse((prev) => {
                            const n = new Set(prev);
                            n.has(g) ? n.delete(g) : n.add(g);
                            return n;
                          })
                        }
                      >
                        {open ? <ChevronDown /> : <ChevronRight />}
                        <Folder />
                        {g}
                        <small>{ids.length}</small>
                      </button>
                      <button
                        className="addGroup"
                        title={"Animate " + g}
                        aria-label={"Animate group " + g}
                        onClick={() => {
                          sequence(ids);
                          startPreview(({version}) => ({version: version + 1, autoPlay: true}));
                          animate(true);
                        }}
                      >
                        <Film />
                      </button>
                    </div>
                    {open &&
                      ids.map((i) => {
                        const f = sheet.frames[i];
                        return (
                          <div
                            key={i}
                            className={"row " + (id === i ? "selected" : "")}
                          >
                            <input
                              type="checkbox"
                              aria-label={"Include " + f.name + " in animation"}
                              checked={seq.includes(i)}
                              onChange={() => toggle(i)}
                            />
                            <button
                              ref={id === i ? row : null}
                              className="filename"
                              title={"Copy " + f.name}
                              aria-current={id === i || undefined}
                              onClick={() => {
                                select(i);
                                copy(f.name);
                              }}
                            >
                              <span className="tiny">
                                <Thumb sheet={sheet} frame={f} size={25} />
                              </span>
                              <code>{f.name}</code>
                              {id === i &&
                                (copied === f.name ? <Check /> : <Copy />)}
                            </button>
                          </div>
                        );
                      })}
                  </div>
                );
              })}
              {!groups.size && <p className="muted">No matching sprites.</p>}
            </div>
            <button className="animationButton" onClick={beginAnim}>
              <Film />
              Animation <span className="count">{seq.length}</span>
            </button>
          </aside>
          <section className="desk">
            <div className="docbar">
              <div className="docname">
                <span className="fileIcon">
                  <Layers />
                </span>
                <div>
                  {session.pages.length === 1 ? (
                    <strong>{sheet.name}</strong>
                  ) : (
                    <select
                      aria-label="Active sheet"
                      value={pi}
                      onChange={(e) => {
                        reset();
                        pageIndex(+e.target.value);
                      }}
                    >
                      {session.pages.map((p, i) => (
                        <option key={i} value={i}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <small>{sheet.frames.length} sprites</small>
                </div>
              </div>
              <div className="actions">
                <button
                  title="Slice sheet"
                  onClick={() => modal("Slice sheet")}
                >
                  <Scissors />
                  <span>Slice</span>
                </button>
                <button title="Export" onClick={() => modal("Export")}>
                  <Download />
                  <span>Export</span>
                </button>
              </div>
            </div>
            <Stage
              sheet={sheet}
              id={id}
              onSelect={choose}
              manual={manual}
              setManual={draw}
              onEdit={(f) =>
                update(
                  sheet.frames.map((old, i) => (i === id ? f : old)),
                  id,
                  false,
                )
              }
              onDraw={(f) =>
                update([...sheet.frames, f], sheet.frames.length, false)
              }
            />
            {frame ? (
              <div className="inspector">
                <div className="swatch checker">
                  <Thumb sheet={sheet} frame={frame} size={60} />
                </div>
                <div className="identity">
                  <small>Selected sprite</small>
                  <strong>{frame.name}</strong>
                  <span>
                    {frame.sw} × {frame.sh} px
                  </span>
                </div>
                <div className="coords">
                  {(["x", "y", "w", "h"] as const).map((k) => (
                    <div key={k}>
                      <small>{k.toUpperCase()}</small>
                      <code>{frame[k]}</code>
                    </div>
                  ))}
                </div>
                <div className="inspectActions">
                  <button onClick={() => copy(frame.name)}>
                    {copied === frame.name ? <Check /> : <Copy />}
                    {copied === frame.name ? "Copied" : "Copy name"}
                  </button>
                  <button
                    aria-label="Frame details and editing"
                    onClick={() => modal("Frame details")}
                  >
                    <SlidersHorizontal />
                  </button>
                </div>
              </div>
            ) : (
              <div className="empty">
                Choose Slice to identify frames, or draw a rectangle on the
                sheet.
              </div>
            )}
            <button
              className="mobileTree mobileOnly"
              onClick={() => showDrawer(!drawer)}
            >
              <PanelLeft /> {drawer ? "Hide" : "Show"} sprite tree
            </button>
          </section>
        </div>
      ) : (
        <div className="empty">
          <SquareDashed />{" "}
          {busy
            ? "Opening atlas…"
            : "Open a sprite sheet and its atlas metadata."}
        </div>
      )}
      {anim && sheet && (
        <Animation
          key={previewStart.version}
          autoPlay={previewStart.autoPlay}
          sheet={sheet}
          sequence={seq}
          setSequence={sequence}
          onClose={() => animate(false)}
        />
      )}
      <dialog
        ref={modalRef}
        onCancel={() => modal("")}
        onClick={(e) => {
          if (e.target === modalRef.current) modal("");
        }}
      >
        <div className="modalBody">
          <div className="modalHead">
            <h2>{dialog}</h2>
            <button aria-label="Close dialog" onClick={() => modal("")}>
              <X />
            </button>
          </div>
          {dialog === "Slice sheet" && sheet && (
            <>
              <p>
                Use the atlas file, detect nontransparent regions, or set a
                grid. Applying a mode replaces this sheet’s current frames.
              </p>
              <div className="stack">
                <button
                  disabled={!sheet.metadata.length}
                  onClick={() => update(sheet.metadata.slice())}
                >
                  <FileJson />
                  Restore atlas metadata
                </button>
                <button onClick={() => action(() => update(detect(sheet)))}>
                  <ScanIcon />
                  Detect transparent regions
                </button>
                <button
                  onClick={() => {
                    draw(true);
                    modal("");
                  }}
                >
                  <SquareDashed />
                  Draw a frame
                </button>
              </div>
              <h3>Grid slicing</h3>
              <label>
                Cell preset{" "}
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value)
                      setGrid([
                        +e.target.value,
                        +e.target.value,
                        ...grid.slice(2),
                      ]);
                  }}
                >
                  <option value="">Custom</option>
                  {[8, 16, 32, 64, 128, 256, 512].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <div className="fields">
                {[
                  "Cell width",
                  "Cell height",
                  "Offset X",
                  "Offset Y",
                  "Gap X",
                  "Gap Y",
                ].map((s, i) => (
                  <label key={s}>
                    {s}
                    <input
                      type="number"
                      min={i < 2 ? 1 : 0}
                      value={grid[i]}
                      onChange={(e) =>
                        setGrid(
                          grid.map((v, j) => (i === j ? +e.target.value : v)),
                        )
                      }
                    />
                  </label>
                ))}
              </div>
              <button
                className="primary"
                onClick={() => action(() => applyGrid(false))}
              >
                Apply grid
              </button>
              {session.pages.length > 1 && (
                <button onClick={() => action(() => applyGrid(true))}>
                  Apply grid to all {session.pages.length} sheets
                </button>
              )}
            </>
          )}
          {dialog === "Export" && sheet && (
            <div className="stack">
              <button
                disabled={!frame || busy}
                onClick={() =>
                  action(async () => {
                    download(
                      await png(sheet, frame),
                      frame.name.replace(/\.[^.]+$/, "") + ".png",
                    );
                    modal("");
                  })
                }
              >
                Selected sprite as PNG
              </button>
              <button
                disabled={!session.pages.some(p => p.frames.length) || busy}
                onClick={() =>
                  action(async () => {
                    await exportZip(session.pages);
                    modal("");
                  })
                }
              >
                All sprites and manifest as ZIP
              </button>
              <button
                onClick={() => {
                  download(
                    new Blob([manifest(session.pages)], {
                      type: "application/json",
                    }),
                    "frames.json",
                  );
                  modal("");
                }}
              >
                Download frames.json
              </button>
            </div>
          )}
          {dialog === "Frame details" && frame && (
            <form
              key={pi + "-" + id}
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                action(() => {
                  const patch = Object.fromEntries(data);
                  const sameSize =
                    +String(patch.w) === frame.w &&
                    +String(patch.h) === frame.h;
                  const f = normalize({
                    ...frame,
                    ...patch,
                    ...(sameSize
                      ? {}
                      : { sw: undefined, sh: undefined, dx: 0, dy: 0 }),
                  });
                  update(
                    sheet.frames.map((old, i) => (i === id ? f : old)),
                    id,
                    false,
                  );
                });
              }}
            >
              <label>
                Filename
                <input name="name" defaultValue={frame.name} required />
              </label>
              <div className="fields">
                {(["x", "y", "w", "h"] as const).map((k) => (
                  <label key={k}>
                    {k.toUpperCase()}
                    <input
                      type="number"
                      name={k}
                      defaultValue={frame[k]}
                      min={k === "x" || k === "y" ? 0 : 1}
                      required
                    />
                  </label>
                ))}
              </div>
              <p>
                Source {frame.sw} × {frame.sh} · Offset {frame.dx}, {frame.dy} ·
                Rotation {frame.rotated ? "90°" : "0°"}
                {frame.pivot ? " · Pivot " + JSON.stringify(frame.pivot) : ""}
              </p>
              <div className="actions">
                <button type="submit" className="primary">
                  Save frame
                </button>
                <button
                  type="button"
                  onClick={() =>
                    update(
                      sheet.frames.filter((_, i) => i !== id),
                      Math.max(0, id - 1),
                    )
                  }
                >
                  Delete frame
                </button>
              </div>
            </form>
          )}
        </div>
      </dialog>
      {notice && (
        <div className="toast" role="status">
          {notice}
          <button aria-label="Dismiss message" onClick={() => say("")}>
            <X />
          </button>
        </div>
      )}
    </main>
  );
}
const ScanIcon = SquareDashed;
createRoot(document.getElementById("root")!).render(<App />);
