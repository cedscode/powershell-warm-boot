/** Pictures from src/art on canvases. A pixel of the picture is always a whole number of pixels of the screen, so nothing gets blurred. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { icon } from "../art/icons.js";
import { canvasOf } from "../art/pix.js";

/** Pixels of the screen for one CSS pixel. It changes when the window moves to another screen or the page is zoomed. */
export function useDpr() {
  const [d, set] = useState(() => window.devicePixelRatio || 1);
  useEffect(() => { const f = () => set(window.devicePixelRatio || 1); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  return d;
}
/** The scale closest to the wish that keeps the pixels whole. */
export const snap = (scale, dpr) => Math.max(1, Math.round(scale * dpr)) / dpr;

export function Sprite({ pix, scale = 3, flip = false, className = "", title, style }) {
  const ref = useRef(null), s = snap(scale, useDpr());
  useLayoutEffect(() => { const g = ref.current.getContext("2d"); g.clearRect(0, 0, pix.w, pix.h); g.drawImage(canvasOf(pix), 0, 0); }, [pix]);
  return <canvas ref={ref} width={pix.w} height={pix.h} className={`sprite ${className}`} style={{ width: pix.w * s, height: pix.h * s, ...(flip ? { transform: "scaleX(-1)" } : null), ...style }} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true} />;
}
export const Icon = ({ name, color = "#e6f6f1", scale = 1.5, className = "" }) => <Sprite pix={icon(name, color)} scale={scale} className={`icon ${className}`} />;
