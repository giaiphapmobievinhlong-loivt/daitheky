"use client";
import * as React from "react";

/**
 * Dual-handle price range slider (in tỷ), styled like the source site.
 * When `hi` reaches `max` it means "no upper limit" — the caller should
 * treat that as unbounded so listings priced above `max` still show.
 */
export function PriceRange({
  min = 0,
  max = 10000,
  step = 10,
  lo,
  hi,
  onChange,
  onCommit,
  className,
}: {
  min?: number;
  max?: number;
  step?: number;
  lo: number;
  hi: number;
  onChange: (lo: number, hi: number) => void;
  onCommit?: (lo: number, hi: number) => void;
  className?: string;
}) {
  const commit = () => onCommit?.(lo, hi);
  const r1 = (v: number) => Math.round(v * 10) / 10; // avoid float drift at step 0.1
  const pct = (v: number) => ((v - min) / (max - min)) * 100;
  const loPct = pct(lo);
  const hiPct = pct(hi);
  const hiLabel = hi >= max ? `${max}+` : r1(hi);

  return (
    <div className={className}>
      <div className="mb-1 text-sm text-muted-foreground">
        Giá: <span className="font-medium text-primary">{r1(lo)}–{hiLabel} tỷ</span>
      </div>
      <div className="relative h-5 select-none">
        {/* base track */}
        <div className="absolute left-0 right-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-muted" />
        {/* active fill */}
        <div
          className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-primary"
          style={{ left: `${loPct}%`, right: `${100 - hiPct}%` }}
        />
        {/* low thumb */}
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={lo}
          onChange={(e) => {
            const v = Math.min(Number(e.target.value), hi - step);
            onChange(r1(Math.max(min, v)), hi);
          }}
          onPointerUp={commit}
          onKeyUp={commit}
          className="range-thumb absolute left-0 top-0 h-5 w-full appearance-none bg-transparent"
          style={{ zIndex: lo > max - step * 2 ? 5 : 3 }}
        />
        {/* high thumb */}
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={hi}
          onChange={(e) => {
            const v = Math.max(Number(e.target.value), lo + step);
            onChange(lo, r1(Math.min(max, v)));
          }}
          onPointerUp={commit}
          onKeyUp={commit}
          className="range-thumb absolute left-0 top-0 h-5 w-full appearance-none bg-transparent"
          style={{ zIndex: 4 }}
        />
      </div>
      <style jsx>{`
        .range-thumb {
          pointer-events: none;
        }
        .range-thumb::-webkit-slider-thumb {
          pointer-events: auto;
          -webkit-appearance: none;
          height: 18px;
          width: 18px;
          border-radius: 9999px;
          background: #fff;
          border: 2px solid hsl(var(--primary));
          cursor: pointer;
          box-shadow: 0 1px 2px rgba(0, 0, 0, 0.15);
        }
        .range-thumb::-moz-range-thumb {
          pointer-events: auto;
          height: 18px;
          width: 18px;
          border-radius: 9999px;
          background: #fff;
          border: 2px solid hsl(var(--primary));
          cursor: pointer;
          box-shadow: 0 1px 2px rgba(0, 0, 0, 0.15);
        }
        .range-thumb::-webkit-slider-runnable-track {
          background: transparent;
        }
        .range-thumb::-moz-range-track {
          background: transparent;
        }
      `}</style>
    </div>
  );
}
