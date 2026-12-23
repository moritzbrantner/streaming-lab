export type Vector3 = readonly [number, number, number];
/** Column-major 4x4 matrix. */
export type Matrix4 = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vector3, b: Vector3): Vector3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const normalize = (a: Vector3): Vector3 => {
  const length = Math.hypot(...a);
  if (length === 0) throw new Error("cannot normalize a zero vector");
  return [a[0] / length, a[1] / length, a[2] / length];
};

/** View matrix for a camera at `eye` that looks at the origin. */
export function lookAtOrigin(eye: Vector3): Matrix4 {
  const back = normalize(eye);
  // Looking straight down has no horizontal right vector for a vertical up vector.
  const up: Vector3 = Math.abs(back[1]) > 0.999 ? [0, 0, -Math.sign(back[1])] : [0, 1, 0];
  const right = normalize(cross(up, back));
  const above = cross(back, right);
  return [
    right[0],
    above[0],
    back[0],
    0,
    right[1],
    above[1],
    back[1],
    0,
    right[2],
    above[2],
    back[2],
    0,
    -dot(right, eye),
    -dot(above, eye),
    -dot(back, eye),
    1,
  ];
}

/** Perspective projection with WebGPU depth, from 0 at `near` to 1 at `far`. */
export function perspective(
  verticalFov: number,
  aspect: number,
  near: number,
  far: number,
): Matrix4 {
  const scale = 1 / Math.tan(verticalFov / 2);
  return [
    scale / aspect,
    0,
    0,
    0,
    0,
    scale,
    0,
    0,
    0,
    0,
    far / (near - far),
    -1,
    0,
    0,
    (near * far) / (near - far),
    0,
  ];
}

/** Camera position on a sphere around the origin. */
export function orbit(yaw: number, pitch: number, distance: number): Vector3 {
  return [
    distance * Math.cos(pitch) * Math.sin(yaw),
    distance * Math.sin(pitch),
    distance * Math.cos(pitch) * Math.cos(yaw),
  ];
}
