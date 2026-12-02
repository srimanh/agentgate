"use client";

import { useEffect, useRef } from "react";

const VERT = /* glsl */ `
attribute vec2 position;
varying vec2 vUv;
void main() { vUv = position * 0.5 + 0.5; gl_Position = vec4(position, 0.0, 1.0); }
`;

// Gate field: vertical "gate" bars + slow scanline sweep, warped toward the cursor,
// tinted allow → ask → block across the width. Kept dim; it is background texture.
const FRAG = /* glsl */ `
precision mediump float;
varying vec2 vUv;
uniform float uTime;
uniform vec2 uMouse;
uniform vec2 uRes;
const vec3 ALLOW = vec3(0.0, 0.816, 0.518);
const vec3 ASK = vec3(1.0, 0.761, 0.278);
const vec3 BLOCK = vec3(1.0, 0.231, 0.188);
void main() {
  vec2 uv = vUv;
  vec2 p = uv * vec2(uRes.x / uRes.y, 1.0);
  vec2 m = uMouse * vec2(uRes.x / uRes.y, 1.0);
  float d = distance(p, m);
  float pull = exp(-d * 3.2);
  float x = uv.x + pull * 0.035 * sin(uTime * 1.3 + uv.y * 9.0);
  float bars = smoothstep(0.92, 1.0, abs(sin(x * 3.14159 * 24.0)));
  float scan = smoothstep(0.985, 1.0, sin((uv.y - uTime * 0.06) * 6.28318 * 1.5));
  float rows = 0.5 + 0.5 * sin(uv.y * uRes.y * 0.5);
  vec3 tint = mix(mix(ALLOW, ASK, smoothstep(0.0, 0.55, uv.x)), BLOCK, smoothstep(0.45, 1.0, uv.x));
  float fade = smoothstep(0.0, 0.35, uv.y) * smoothstep(1.0, 0.6, uv.y);
  float a = (bars * 0.16 + scan * 0.22 + pull * 0.18) * fade * (0.75 + 0.25 * rows);
  gl_FragColor = vec4(tint * a, a);
}
`;

/** Lazy OGL shader background for the hero. 30fps cap, DPR ≤ 1.5, paused off-screen/hidden. */
export default function GateField() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    let raf = 0;
    let visible = true;
    let disposed = false;
    let cleanup = () => {};

    void import("ogl").then(({ Renderer, Program, Mesh, Triangle }) => {
      if (disposed) return;
      const renderer = new Renderer({
        dpr: Math.min(window.devicePixelRatio, 1.5),
        alpha: true,
        premultipliedAlpha: true,
        antialias: false,
      });
      const gl = renderer.gl;
      gl.canvas.style.width = "100%";
      gl.canvas.style.height = "100%";
      host.appendChild(gl.canvas);
      const mouse = { x: 0.7, y: 0.5, tx: 0.7, ty: 0.5 };
      const program = new Program(gl, {
        vertex: VERT,
        fragment: FRAG,
        transparent: true,
        uniforms: {
          uTime: { value: 0 },
          uMouse: { value: [mouse.x, mouse.y] },
          uRes: { value: [1, 1] },
        },
      });
      const mesh = new Mesh(gl, { geometry: new Triangle(gl), program });
      const resize = () => {
        const r = host.getBoundingClientRect();
        renderer.setSize(r.width, r.height);
        program.uniforms.uRes.value = [r.width, r.height];
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(host);
      const onMove = (e: PointerEvent) => {
        const r = host.getBoundingClientRect();
        mouse.tx = (e.clientX - r.left) / r.width;
        mouse.ty = 1 - (e.clientY - r.top) / r.height;
      };
      window.addEventListener("pointermove", onMove, { passive: true });
      const io = new IntersectionObserver(([e]) => {
        visible = !!e?.isIntersecting;
        if (visible && !raf) raf = requestAnimationFrame(tick);
      });
      io.observe(host);
      const start = performance.now();
      let last = 0;
      function tick(t: number) {
        raf = 0;
        if (!visible || document.hidden) return;
        if (t - last < 33) {
          raf = requestAnimationFrame(tick);
          return;
        }
        last = t;
        mouse.x += (mouse.tx - mouse.x) * 0.06;
        mouse.y += (mouse.ty - mouse.y) * 0.06;
        program.uniforms.uMouse.value = [mouse.x, mouse.y];
        program.uniforms.uTime.value = (t - start) / 1000;
        renderer.render({ scene: mesh });
        raf = requestAnimationFrame(tick);
      }
      const onVis = () => {
        if (!document.hidden && visible && !raf) raf = requestAnimationFrame(tick);
      };
      document.addEventListener("visibilitychange", onVis);
      raf = requestAnimationFrame(tick);
      requestAnimationFrame(() => host.classList.add("opacity-100"));
      cleanup = () => {
        cancelAnimationFrame(raf);
        ro.disconnect();
        io.disconnect();
        window.removeEventListener("pointermove", onMove);
        document.removeEventListener("visibilitychange", onVis);
        gl.getExtension("WEBGL_lose_context")?.loseContext();
        gl.canvas.remove();
      };
    });

    return () => {
      disposed = true;
      cleanup();
    };
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden
      className="absolute inset-0 opacity-0 transition-opacity duration-1000"
    />
  );
}
