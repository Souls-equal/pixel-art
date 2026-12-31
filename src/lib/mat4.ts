/** Petites matrices 4×4 en colonnes, comme WebGL les attend */

export type Mat4 = Float32Array;

export function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = sum;
    }
  }
  return out;
}

export function ortho(
  left: number,
  right: number,
  bottom: number,
  top: number,
  near: number,
  far: number
): Mat4 {
  return new Float32Array([
    2 / (right - left), 0, 0, 0,
    0, 2 / (top - bottom), 0, 0,
    0, 0, -2 / (far - near), 0,
    -(right + left) / (right - left),
    -(top + bottom) / (top - bottom),
    -(far + near) / (far - near),
    1,
  ]);
}

/** Rotation « vue de dessus » (azimut) puis « de côté » (élévation), en mat3 colonnes */
export function rotation(azim: number, elev: number): Float32Array {
  const ca = Math.cos(azim);
  const sa = Math.sin(azim);
  const ce = Math.cos(elev);
  const se = Math.sin(elev);
  return new Float32Array([ca, se * sa, -ce * sa, 0, ce, se, sa, -se * ca, ce * ca]);
}

export const toMat4 = (m: Float32Array): Mat4 =>
  new Float32Array([
    m[0], m[1], m[2], 0,
    m[3], m[4], m[5], 0,
    m[6], m[7], m[8], 0,
    0, 0, 0, 1,
  ]);

/** Applique une mat4 (colonne) à un point homogène */
export function transform(m: Mat4, x: number, y: number, z: number): [number, number, number] {
  const w = m[3] * x + m[7] * y + m[11] * z + m[15];
  return [
    (m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
    (m[1] * x + m[5] * y + m[9] * z + m[13]) / w,
    (m[2] * x + m[6] * y + m[10] * z + m[14]) / w,
  ];
}

/** Applique une mat3 (colonne) à un vecteur */
export function transformDirection(m: Float32Array, x: number, y: number, z: number) {
  return [
    m[0] * x + m[3] * y + m[6] * z,
    m[1] * x + m[4] * y + m[7] * z,
    m[2] * x + m[5] * y + m[8] * z,
  ] as [number, number, number];
}
