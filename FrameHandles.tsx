import { useRef } from "react";
import type { Frame, Sheet } from "./types";
import { normalize } from "./atlas.mjs";
type Bounds = { x: number; y: number; w: number; h: number };
export function FrameHandles({
  sheet,
  frame,
  preview,
  change,
  finish,
}: {
  sheet: Sheet;
  frame: Frame;
  preview: Bounds | null;
  change: (r: Bounds | null) => void;
  finish: (f: Frame) => void;
}) {
  const drag = useRef<{
    x: number;
    y: number;
    sx: number;
    sy: number;
    resize: boolean;
  } | null>(null);
  const r = preview ?? frame;
  function stop(e: React.PointerEvent) {
    e.stopPropagation();
    const state = drag.current;
    drag.current = null;
    if (!state) return;
    if (preview) {
      const resized = preview.w !== frame.w || preview.h !== frame.h;
      finish(
        normalize({
          ...frame,
          ...preview,
          ...(resized ? { sw: undefined, sh: undefined, dx: 0, dy: 0 } : {}),
        }),
      );
    }
    change(null);
  }
  return (
    <div
      className="handles"
      aria-label="Drag selected frame to move it"
      style={{
        left: (100 * r.x) / sheet.width + "%",
        top: (100 * r.y) / sheet.height + "%",
        width: (100 * r.w) / sheet.width + "%",
        height: (100 * r.h) / sheet.height + "%",
      }}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        e.stopPropagation();
        const box = e.currentTarget.parentElement!.getBoundingClientRect();
        drag.current = {
          x: e.clientX,
          y: e.clientY,
          sx: sheet.width / box.width,
          sy: sheet.height / box.height,
          resize: (e.target as HTMLElement).classList.contains("resizeHandle"),
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        e.stopPropagation();
        const dx = Math.round((e.clientX - d.x) * d.sx),
          dy = Math.round((e.clientY - d.y) * d.sy);
        const cap = (n: number, lo: number, hi: number) =>
          Math.min(hi, Math.max(lo, n));
        change(
          d.resize
            ? {
                ...frame,
                w: cap(frame.w + dx, 1, sheet.width - frame.x),
                h: cap(frame.h + dy, 1, sheet.height - frame.y),
              }
            : {
                ...frame,
                x: cap(frame.x + dx, 0, sheet.width - frame.w),
                y: cap(frame.y + dy, 0, sheet.height - frame.h),
              },
        );
      }}
      onPointerUp={stop}
      onPointerCancel={() => {
        drag.current = null;
        change(null);
      }}
    >
      <span className="resizeHandle" title="Drag to resize" />
    </div>
  );
}
