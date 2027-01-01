import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { multiply, ortho, rotation, toMat4 } from "../lib/mat4";
import type { ModelMesh } from "../lib/model3d";
import { useI18n } from "../lib/i18n";
import { cn } from "../utils/cn";

/* ------------------------------------------------------------------ */
/*  Shaders                                                            */
/* ------------------------------------------------------------------ */

const VERTEX = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec3 aColor;
uniform mat4 uMvp;
uniform mat3 uRotation;
varying vec3 vColor;
void main() {
  vec3 n = normalize(uRotation * aNormal);
  float key = max(dot(n, normalize(vec3(0.35, 0.55, 0.75))), 0.0);
  float fill = max(dot(n, normalize(vec3(-0.45, -0.25, -0.55))), 0.0);
  vColor = aColor * (0.34 + 0.62 * key + 0.14 * fill);
  gl_Position = uMvp * vec4(aPosition, 1.0);
}
`;

const FRAGMENT = `
precision mediump float;
varying vec3 vColor;
void main() {
  gl_FragColor = vec4(vColor, 1.0);
}
`;

type GL = WebGLRenderingContext | WebGL2RenderingContext;

function compile(gl: GL, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

interface Buffers {
  mesh: ModelMesh;
  position: WebGLBuffer;
  normal: WebGLBuffer;
  color: WebGLBuffer;
  index: WebGLBuffer;
  indexType: number;
}

interface Props {
  mesh: ModelMesh;
  className?: string;
}

export default function ModelPreview({ mesh, className }: Props) {
  const { t } = useI18n();
  const holderRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const glRef = useRef<GL | null>(null);
  const programRef = useRef<WebGLProgram | null>(null);
  const buffersRef = useRef<Buffers | null>(null);
  const uintRef = useRef(false);
  const locationsRef = useRef<{
    position: number;
    normal: number;
    color: number;
    mvp: WebGLUniformLocation | null;
    rotation: WebGLUniformLocation | null;
  } | null>(null);

  const [size, setSize] = useState({ w: 0, h: 0 });
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState({ azim: -0.65, elev: 0.5, zoom: 1 });
  const dragRef = useRef<{ x: number; y: number; azim: number; elev: number } | null>(null);

  /* Contexte + programme */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = (canvas.getContext("webgl2", { antialias: true }) ??
      canvas.getContext("webgl", { antialias: true })) as GL | null;
    if (!gl) {
      setFailed(true);
      return;
    }
    const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    if (!vs || !fs || !program) {
      setFailed(true);
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      setFailed(true);
      return;
    }
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clearColor(0.043, 0.043, 0.055, 1);
    locationsRef.current = {
      position: gl.getAttribLocation(program, "aPosition"),
      normal: gl.getAttribLocation(program, "aNormal"),
      color: gl.getAttribLocation(program, "aColor"),
      mvp: gl.getUniformLocation(program, "uMvp"),
      rotation: gl.getUniformLocation(program, "uRotation"),
    };
    glRef.current = gl;
    programRef.current = program;
    // WebGL 2 accepte les indices 32 bits nativement ; WebGL 1 a besoin de l'extension
    const isWebGL2 =
      typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext;
    uintRef.current = isWebGL2 || !!gl.getExtension("OES_element_index_uint");

    return () => {
      const buffers = buffersRef.current;
      if (buffers) {
        gl.deleteBuffer(buffers.position);
        gl.deleteBuffer(buffers.normal);
        gl.deleteBuffer(buffers.color);
        gl.deleteBuffer(buffers.index);
      }
      buffersRef.current = null;
      gl.deleteProgram(program);
      programRef.current = null;
      locationsRef.current = null;
      glRef.current = null;
    };
  }, []);

  /* Taille du canevas */
  useLayoutEffect(() => {
    const el = holderRef.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  /* Envoi du maillage puis dessin */
  useEffect(() => {
    const gl = glRef.current;
    const program = programRef.current;
    const canvas = canvasRef.current;
    if (!gl || !program || !canvas || size.w === 0 || size.h === 0) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(size.w * dpr));
    const height = Math.max(1, Math.round(size.h * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    let buffers = buffersRef.current;
    if (buffers?.mesh !== mesh) {
      if (buffers) {
        gl.deleteBuffer(buffers.position);
        gl.deleteBuffer(buffers.normal);
        gl.deleteBuffer(buffers.color);
        gl.deleteBuffer(buffers.index);
      }
      const vertexCount = mesh.positions.length / 3;
      const use32 = vertexCount > 65535;
      if (use32 && !uintRef.current) {
        buffersRef.current = null;
        setFailed(true);
        return;
      }
      const indexData = use32
        ? new Uint32Array(mesh.indices)
        : Uint16Array.from(mesh.indices);

      const make = (data: Float32Array | Uint16Array | Uint32Array, target: number) => {
        const buffer = gl.createBuffer();
        gl.bindBuffer(target, buffer);
        gl.bufferData(target, data, gl.STATIC_DRAW);
        return buffer;
      };

      buffers = {
        mesh,
        position: make(mesh.positions, gl.ARRAY_BUFFER),
        normal: make(mesh.normals, gl.ARRAY_BUFFER),
        color: make(mesh.colors, gl.ARRAY_BUFFER),
        index: make(indexData, gl.ELEMENT_ARRAY_BUFFER),
        indexType: use32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
      };
      buffersRef.current = buffers;
    }

    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!buffers || mesh.indices.length === 0) return;

    const [minX, minY, minZ] = mesh.bounds.min;
    const [maxX, maxY, maxZ] = mesh.bounds.max;
    // Rayon de la sphère englobante : le modèle reste entier à n'importe quel angle
    const radius = Math.max(
      0.5 * Math.hypot(maxX - minX, maxY - minY, maxZ - minZ),
      0.5
    );
    const aspect = width / height;
    const half = (radius / view.zoom) * 1.06;
    const projection = ortho(
      -half * aspect,
      half * aspect,
      -half,
      half,
      -radius * 6,
      radius * 6
    );
    const rotationMatrix = rotation(view.azim, view.elev);
    const mvp = multiply(projection, toMat4(rotationMatrix));

    const locations = locationsRef.current;
    if (!locations) return;
    gl.useProgram(program);
    const bind = (buffer: WebGLBuffer, location: number) => {
      if (location < 0) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 0, 0);
    };

    bind(buffers.position, locations.position);
    bind(buffers.normal, locations.normal);
    bind(buffers.color, locations.color);

    gl.uniformMatrix4fv(locations.mvp, false, mvp);
    gl.uniformMatrix3fv(locations.rotation, false, rotationMatrix);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.index);
    gl.drawElements(gl.TRIANGLES, mesh.indices.length, buffers.indexType, 0);
  }, [mesh, size, view]);

  return (
    <div ref={holderRef} className={cn("relative min-h-0 overflow-hidden bg-zinc-950", className)}>
      <canvas
        ref={canvasRef}
        aria-label={t("Aperçu du modèle 3D")}
        className="block h-full w-full touch-none cursor-grab active:cursor-grabbing"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = { x: e.clientX, y: e.clientY, azim: view.azim, elev: view.elev };
        }}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d) return;
          setView((v) => ({
            ...v,
            azim: d.azim + (e.clientX - d.x) * 0.012,
            elev: Math.max(-1.45, Math.min(1.45, d.elev - (e.clientY - d.y) * 0.012)),
          }));
        }}
        onPointerUp={() => (dragRef.current = null)}
        onPointerCancel={() => (dragRef.current = null)}
        onWheel={(e) => {
          const delta = e.deltaY * 0.0015;
          setView((v) => ({ ...v, zoom: Math.max(0.25, Math.min(6, v.zoom * Math.exp(-delta))) }));
        }}
        onDoubleClick={() => setView({ azim: -0.65, elev: 0.5, zoom: 1 })}
      />

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 px-3 py-2 text-[11px] text-zinc-400">
        <span className="rounded bg-zinc-950/70 px-1.5 py-0.5">
          Glisser pour tourner · molette pour zoomer · double-clic pour recentrer
        </span>
        <button
          type="button"
          onClick={() => setView({ azim: -0.65, elev: 0.5, zoom: 1 })}
          className="pointer-events-auto rounded bg-zinc-800/90 px-2 py-1 font-semibold text-zinc-200 transition-colors hover:bg-zinc-700"
        >
          Recentrer
        </button>
      </div>

      {mesh.stats.boxes === 0 && !failed && (
        <p className="pointer-events-none absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-zinc-400">
          {t("Aucun volume : peignez une épaisseur sur les pixels colorés. Un modèle à 0 px n'a pas de .glb (la texture suffit).")}
        </p>
      )}

      {failed && (
        <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-zinc-400">
          {t("L'aperçu 3D n'est pas disponible dans ce navigateur — l'export .glb reste possible.")}
        </p>
      )}
    </div>
  );
}
