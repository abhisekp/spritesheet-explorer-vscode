import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  X,
  GripHorizontal,
  Repeat2,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";
import { pixels } from "./io";
import type { Sheet, Frame } from "./types";
export function Thumb({
  sheet,
  frame,
  size = 36,
  extent,
}: {
  sheet: Sheet;
  frame: Frame;
  size?: number;
  extent?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const src = pixels(sheet, frame);
    const scale = size / (extent ?? Math.max(src.width, src.height));
    c.width = Math.max(1, Math.round(src.width * scale));
    c.height = Math.max(1, Math.round(src.height * scale));
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, 0, 0, c.width, c.height);
  }, [sheet.image, frame, size, extent]);
  return <canvas ref={ref} aria-hidden="true" />;
}
export function Animation({
  sheet,
  sequence,
  setSequence,
  onClose,
  autoPlay,
}: {
  sheet: Sheet;
  sequence: number[];
  setSequence: (s: number[]) => void;
  onClose: () => void;
  autoPlay: boolean;
}) {
  const [index, idx] = useState(0),
    [play, playing] = useState(autoPlay && sequence.length > 1),
    [fps, rate] = useState(8),
    [loop, looping] = useState(true);
  const [point, move] = useState<{ x: number; y: number } | null>(null);
  const win = useRef<HTMLDivElement>(null),
    drag = useRef<{ x: number; y: number } | null>(null);
  const at = Math.min(index, Math.max(0, sequence.length - 1)),
    f = sheet.frames[sequence[at]];
  const extent = useMemo(() => sequence.reduce((largest, id) =>
    Math.max(largest, sheet.frames[id].sw, sheet.frames[id].sh), 1), [sequence, sheet.frames]);
  useEffect(() => {
    if (sequence.length < 2) {
      playing(false);
      idx(0);
      return;
    }
    if (!play) return;
    const t = setTimeout(() => {
      if (at + 1 >= sequence.length && !loop) {
        playing(false);
        return;
      }
      idx((at + 1) % sequence.length);
    }, 1000 / fps);
    return () => clearTimeout(t);
  }, [play, at, fps, loop, sequence.length]);
  function shift(d: number) {
    const n = at + d;
    if (n < 0 || n >= sequence.length) return;
    const s = [...sequence];
    [s[n], s[at]] = [s[at], s[n]];
    setSequence(s);
    idx(n);
  }
  return (
    <div
      className="animWindow"
      role="dialog"
      aria-label="Animation preview"
      ref={win}
      style={
        point
          ? { left: point.x, top: point.y, right: "auto", bottom: "auto" }
          : undefined
      }
    >
      <div
        className="animHead"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          const r = win.current!.getBoundingClientRect();
          drag.current = { x: e.clientX - r.x, y: e.clientY - r.y };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (drag.current) {
            const r = win.current!.getBoundingClientRect();
            move({
              x: Math.max(
                0,
                Math.min(innerWidth - r.width, e.clientX - drag.current.x),
              ),
              y: Math.max(
                0,
                Math.min(innerHeight - r.height, e.clientY - drag.current.y),
              ),
            });
          }
        }}
        onPointerUp={() => (drag.current = null)}
      >
        <GripHorizontal size={15} />
        <b>Animation preview</b>
        <button aria-label="Close animation" onClick={onClose}>
          <X />
        </button>
      </div>
      <div className="animStage checker">
        {f ? (
          <Thumb sheet={sheet} frame={f} size={150} extent={extent} />
        ) : (
          <span>Select frames using the checkboxes in the tree.</span>
        )}
      </div>
      <div className="transport">
        <button
          aria-label="Previous frame"
          disabled={!sequence.length}
          onClick={() => {
            playing(false);
            idx((at - 1 + sequence.length) % sequence.length);
          }}
        >
          <ChevronLeft />
        </button>
        <button
          className="primary"
          disabled={sequence.length < 2}
          onClick={() => {
            if (!play && !loop && at === sequence.length - 1) idx(0);
            playing(!play);
          }}
        >
          {play ? <Pause /> : <Play />}
          {play ? "Pause" : "Play"}
        </button>
        <button
          aria-label="Next frame"
          disabled={!sequence.length}
          onClick={() => {
            playing(false);
            idx((at + 1) % sequence.length);
          }}
        >
          <ChevronRight />
        </button>
        <label>
          <input
            type="number"
            aria-label="Frames per second"
            value={fps}
            min="1"
            max="60"
            onChange={(e) => rate(Math.min(60, Math.max(1, +e.target.value)))}
          />{" "}
          fps
        </label>
        <button
          aria-label="Loop animation"
          aria-pressed={loop}
          onClick={() => looping(!loop)}
        >
          <Repeat2 />
        </button>
      </div>
      <div className="film">
        {sequence.map((id, i) => (
          <button
            key={id}
            title={sheet.frames[id].name}
            aria-label={"Sequence frame " + (i + 1)}
            aria-pressed={i === at}
            onClick={() => {
              idx(i);
              playing(false);
            }}
          >
            <Thumb sheet={sheet} frame={sheet.frames[id]} size={29} />
          </button>
        ))}
      </div>
      <div className="animFoot">
        <span>{f ? f.name : "No frames"}</span>
        <button
          disabled={!at}
          aria-label="Move frame earlier"
          onClick={() => shift(-1)}
        >
          <ArrowLeft />
        </button>
        <button
          disabled={at >= sequence.length - 1}
          aria-label="Move frame later"
          onClick={() => shift(1)}
        >
          <ArrowRight />
        </button>
        <button
          disabled={!f}
          aria-label="Remove animation frame"
          onClick={() => setSequence(sequence.filter((_, i) => i !== at))}
        >
          <X />
        </button>
      </div>
    </div>
  );
}
