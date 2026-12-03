import { useEffect, useRef, useState } from "react";
import {
  Minus,
  Plus,
  Maximize,
  Scan,
  MousePointer2,
  PencilRuler,
} from "lucide-react";
import { FrameHandles } from "./FrameHandles";
import { hitTest, normalize } from "./atlas.mjs";
import type { Sheet, Frame } from "./types";
type Point = { x: number; y: number };
export function Stage({
  sheet,
  id,
  onSelect,
  onDraw,
  onEdit,
  manual,
  setManual,
}: {
  sheet: Sheet;
  id: number;
  onSelect: (i: number) => void;
  onDraw: (f: Frame) => void;
  onEdit: (f: Frame) => void;
  manual: boolean;
  setManual: (v: boolean) => void;
}) {
  const area = useRef<HTMLDivElement>(null),
    img = useRef<HTMLDivElement>(null),
    start = useRef<Point | null>(null);
  const [size, resize] = useState({ w: 500, h: 500 }),
    [zoom, setZoom] = useState(1),
    [bounds, setBounds] = useState(false),
    [hover, setHover] = useState(-1),
    [tentative, setTentative] = useState<{
      x: number;
      y: number;
      w: number;
      h: number;
    } | null>(null);
  useEffect(() => {
    const el = area.current!;
    const ro = new ResizeObserver(() =>
      resize({ w: el.clientWidth, h: el.clientHeight }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    setZoom(1);
    setHover(-1);
  }, [sheet.url]);
  const [adjust, adjusting] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const scale =
    Math.max(
      0.01,
      Math.min((size.w - 36) / sheet.width, (size.h - 28) / sheet.height),
    ) * zoom;
  function point(e: React.PointerEvent | React.MouseEvent) {
    const r = img.current!.getBoundingClientRect();
    return {
      x: Math.floor(((e.clientX - r.left) * sheet.width) / r.width),
      y: Math.floor(((e.clientY - r.top) * sheet.height) / r.height),
    };
  }
  function rect(a: Point, b: Point) {
    const x = Math.max(0, Math.min(a.x, b.x)),
      y = Math.max(0, Math.min(a.y, b.y));
    return {
      x,
      y,
      w: Math.min(sheet.width, Math.max(a.x, b.x) + 1) - x,
      h: Math.min(sheet.height, Math.max(a.y, b.y) + 1) - y,
    };
  }
  function style(f: { x: number; y: number; w: number; h: number }) {
    return {
      left: (100 * f.x) / sheet.width + "%",
      top: (100 * f.y) / sheet.height + "%",
      width: (100 * f.w) / sheet.width + "%",
      height: (100 * f.h) / sheet.height + "%",
    };
  }
  const current = sheet.frames[id],
    over = sheet.frames[hover];
  return (
    <section className="viewer">
      <div className="viewerbar">
        <div className="toolset">
          <button
            aria-label="Select sprites"
            aria-pressed={!manual}
            onClick={() => setManual(false)}
          >
            <MousePointer2 />
          </button>
          <button
            title="Draw frame"
            aria-label="Draw frame"
            aria-pressed={manual}
            onClick={() => setManual(true)}
          >
            <PencilRuler />
          </button>
          <i />
          <button
            title="Show frame bounds"
            aria-label="Show frame bounds"
            aria-pressed={bounds}
            onClick={() => setBounds(!bounds)}
          >
            <Scan />
          </button>
        </div>
        <span className="viewerLabel">
          {manual ? "Draw a frame" : "Atlas view"}
        </span>
        <div className="toolset">
          <button
            aria-label="Zoom out"
            disabled={zoom <= 0.5}
            onClick={() => setZoom((z) => Math.max(0.5, z / 1.5))}
          >
            <Minus />
          </button>
          <span>{Math.round(scale * 100)}%</span>
          <button
            aria-label="Zoom in"
            disabled={zoom >= 12}
            onClick={() => setZoom((z) => Math.min(12, z * 1.5))}
          >
            <Plus />
          </button>
          <i />
          <button aria-label="Fit atlas" onClick={() => setZoom(1)}>
            <Maximize />
          </button>
        </div>
      </div>
      <div className="stage" ref={area}>
        <div className="stageInner">
          <div
            className={"sheet checker " + (manual ? "draw" : "")}
            ref={img}
            role="img"
            aria-label={"Interactive atlas " + sheet.name}
            style={{ width: sheet.width * scale, height: sheet.height * scale }}
            onPointerDown={(e) => {
              if (manual) {
                start.current = point(e);
                e.currentTarget.setPointerCapture(e.pointerId);
              }
            }}
            onPointerLeave={() => setHover(-1)}
            onPointerCancel={() => {
              start.current = null;
              setTentative(null);
            }}
            onPointerMove={(e) => {
              const p = point(e);
              if (start.current) setTentative(rect(start.current, p));
              else setHover(hitTest(sheet.frames, p.x, p.y));
            }}
            onPointerUp={(e) => {
              if (!manual || !start.current) return;
              const r = rect(start.current, point(e));
              start.current = null;
              setTentative(null);
              if (r.w > 0 && r.h > 0)
                onDraw(
                  normalize({
                    ...r,
                    name: "manual_" + (sheet.frames.length + 1) + ".png",
                  }),
                );
            }}
            onClick={(e) => {
              if (!manual) {
                const p = point(e),
                  i = hitTest(sheet.frames, p.x, p.y);
                if (i >= 0) onSelect(i);
              }
            }}
          >
            <img src={sheet.url} alt="" draggable={false} />
            {bounds &&
              sheet.frames.map((f, i) => (
                <div key={i} className="frameBox" style={style(f)} />
              ))}
            {over && hover !== id && !manual && (
              <div className="frameBox hoverBox" style={style(over)} />
            )}{" "}
            {current && (
              <div className="frameBox selectedBox" style={style(current)} />
            )}{" "}
            {manual && current && (
              <FrameHandles
                sheet={sheet}
                frame={current}
                preview={adjust}
                change={adjusting}
                finish={onEdit}
              />
            )}{" "}
            {tentative && (
              <div className="frameBox selectedBox" style={style(tentative)} />
            )}
          </div>
        </div>
      </div>
      <div className="viewerfoot">
        <span>{over?.name ?? sheet.name}</span>
        <span>
          {sheet.width} × {sheet.height} px
        </span>
      </div>
    </section>
  );
}
