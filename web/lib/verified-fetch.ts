import { canonicalMeshBytes } from "./mesh-refinement";
import type { MeshGeometry } from "./object-asset";

export async function sha256Hex(bytes: BufferSource) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join(
    "",
  );
}

export async function textSha256(text: string) {
  return sha256Hex(new TextEncoder().encode(text));
}

export async function geometrySha256(geometry: MeshGeometry) {
  return sha256Hex(canonicalMeshBytes(geometry));
}

export async function fetchText(url: string, signal: AbortSignal) {
  const response = await fetch(url, { cache: "no-store", signal });
  if (!response.ok) throw new Error(`request failed with ${response.status}`);
  return response.text();
}

/** Resolves only when the received bytes have the declared length and SHA-256. */
export async function fetchVerifiedBytes(
  url: string,
  expected: { byteLength: number; sha256: string },
  signal: AbortSignal,
) {
  const response = await fetch(url, { cache: "no-store", signal });
  if (!response.ok) throw new Error(`request failed with ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength !== expected.byteLength) {
    throw new Error(
      `byte length mismatch: expected ${expected.byteLength}, got ${bytes.byteLength}`,
    );
  }
  if ((await sha256Hex(bytes)) !== expected.sha256) throw new Error("SHA-256 mismatch");
  return bytes;
}

export async function fetchVerifiedText(
  url: string,
  expected: { byteLength: number; sha256: string },
  signal: AbortSignal,
) {
  return new TextDecoder().decode(await fetchVerifiedBytes(url, expected, signal));
}
