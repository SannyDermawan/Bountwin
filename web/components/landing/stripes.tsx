"use client";
import { useEffect, useRef } from "react";
import { cx } from "../ui";

// Diagonal glass ribbons, drawn once per size on a 2D canvas: a cylinder gradient across
// each ribbon, a fade along its length, film grain, and a radial falloff into black.
// Thin ribbons stand for the reviewer's 20, wide ones for the developer's 80.
const BANDS = [
  { x: -470, w: 46, l: 760, o: 120 },
  { x: -395, w: 96, l: 980, o: -40 },
  { x: -268, w: 58, l: 1060, o: 60 },
  { x: -178, w: 138, l: 1240, o: -20 },
  { x: -6, w: 70, l: 1180, o: 80 },
  { x: 96, w: 150, l: 1320, o: 10 },
  { x: 282, w: 62, l: 1060, o: 110 },
  { x: 376, w: 112, l: 940, o: -60 },
  { x: 524, w: 40, l: 720, o: 40 },
];

const PALETTE = {
  edge: "rgba(2,22,15,0)",
  dark: "#04261a",
  base: "#0b7a50",
  core: "#18d48a",
  glint: "#b8ffe0",
  core2: "#10a56b",
};

function render(canvas: HTMLCanvasElement, intensity: number) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = canvas.clientWidth;
  const H = canvas.clientHeight;
  if (!W || !H) return;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);

  const scale = Math.max(0.6, Math.min(1.35, W / 1150));
  const off = document.createElement("canvas");
  off.width = canvas.width;
  off.height = canvas.height;
  const o = off.getContext("2d")!;

  for (const b of BANDS) {
    o.setTransform(dpr, 0, 0, dpr, 0, 0);
    o.clearRect(0, 0, W, H);
    o.translate(W / 2, H * 0.47);
    o.rotate(-0.7);
    o.scale(scale, scale);
    const x0 = b.x;
    const across = o.createLinearGradient(x0, 0, x0 + b.w, 0);
    across.addColorStop(0, PALETTE.edge);
    across.addColorStop(0.08, PALETTE.dark);
    across.addColorStop(0.3, PALETTE.base);
    across.addColorStop(0.55, PALETTE.core);
    across.addColorStop(0.68, PALETTE.glint);
    across.addColorStop(0.8, PALETTE.core2);
    across.addColorStop(0.96, PALETTE.dark);
    across.addColorStop(1, PALETTE.edge);
    o.fillStyle = across;
    const y0 = -b.l / 2 + b.o;
    o.beginPath();
    o.roundRect(x0, y0, b.w, b.l, b.w / 2);
    o.fill();
    // fade along the ribbon: both ends dissolve, brightest just past the middle
    o.globalCompositeOperation = "destination-in";
    const along = o.createLinearGradient(0, y0, 0, y0 + b.l);
    along.addColorStop(0, "rgba(0,0,0,0)");
    along.addColorStop(0.3, "rgba(0,0,0,0.85)");
    along.addColorStop(0.58, "rgba(0,0,0,1)");
    along.addColorStop(0.82, "rgba(0,0,0,0.6)");
    along.addColorStop(1, "rgba(0,0,0,0)");
    o.fillStyle = along;
    o.fillRect(x0 - 2, y0, b.w + 4, b.l);
    o.globalCompositeOperation = "source-over";
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(off, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // radial falloff into the page black
  ctx.globalCompositeOperation = "destination-in";
  const r = ctx.createRadialGradient(W / 2, H * 0.46, 0, W / 2, H * 0.46, Math.max(W, H) * 0.43);
  r.addColorStop(0, "rgba(0,0,0,1)");
  r.addColorStop(0.5, "rgba(0,0,0,0.92)");
  r.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = r;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = "source-over";

  // film grain + dithered edges
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (!a) continue;
    const n = (Math.random() - 0.5) * 34;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    const t = a / 255;
    d[i + 3] = Math.max(0, Math.min(255, (a + (Math.random() - 0.5) * 160 * t * (1 - t)) * intensity));
  }
  ctx.putImageData(img, 0, 0);
}

export function Stripes({ className, intensity = 1, parallax = true }: { className?: string; intensity?: number; parallax?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const c = canvas.current!;
    let w = 0;
    const draw = () => {
      if (c.clientWidth === w) return;
      w = c.clientWidth;
      render(c, intensity);
      c.dataset.ready = "true";
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => ro.disconnect();
  }, [intensity]);

  useEffect(() => {
    if (!parallax || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const x = (e.clientX / window.innerWidth - 0.5) * -22;
        const y = (e.clientY / window.innerHeight - 0.5) * -14;
        wrap.current?.style.setProperty("transform", `translate3d(${x}px, ${y}px, 0)`);
      });
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [parallax]);

  return (
    <div aria-hidden className={cx("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      <div ref={wrap} className="absolute -inset-8 transition-transform duration-[1200ms] ease-[var(--ease-out-soft)]">
        <div className="size-full motion-safe:animate-[breathe_18s_ease-in-out_infinite_alternate]">
          <canvas
            ref={canvas}
            className="size-full opacity-0 transition-[opacity,transform] duration-[1600ms] ease-[var(--ease-out-quint)] data-[ready=true]:opacity-100 motion-safe:scale-[1.05] motion-safe:data-[ready=true]:scale-100"
          />
        </div>
      </div>
    </div>
  );
}
