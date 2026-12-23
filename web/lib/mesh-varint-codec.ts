// Shared lossless mesh codec kernel: LEB128 uint32 varints, per-axis float32 XOR deltas for positions,
// and zigzag deltas for indices. Refinement deltas and region packages both build on these primitives.

export type Float32Position = [number, number, number];

export function encodeUnsignedVarints(values: readonly number[]) {
  const bytes: number[] = [];
  for (const originalValue of values) {
    if (!Number.isInteger(originalValue) || originalValue < 0 || originalValue > 0xffffffff) {
      throw new Error("varint values must be uint32");
    }
    let value = originalValue;
    while (value >= 0x80) {
      bytes.push((value % 0x80) | 0x80);
      value = Math.floor(value / 0x80);
    }
    bytes.push(value);
  }
  return Uint8Array.from(bytes);
}

/** Reads `count` canonical uint32 varints starting at `offset`; returns the values and the next offset. */
export function readUnsignedVarints(
  bytes: Uint8Array,
  offset: number,
  count: number,
  label: string,
) {
  const values: number[] = [];
  let cursor = offset;

  while (values.length < count) {
    let value = 0;
    let shift = 0;
    while (true) {
      if (cursor >= bytes.length) throw new Error(`${label} varint payload ended early`);
      const byte = bytes[cursor];
      cursor += 1;
      const payload = byte & 0x7f;
      if (shift === 28 && payload > 0x0f) throw new Error(`${label} varint exceeds uint32`);
      value += payload * 2 ** shift;
      if ((byte & 0x80) === 0) {
        if (shift > 0 && payload === 0) throw new Error(`${label} varint is not canonical`);
        values.push(value);
        break;
      }
      if (shift === 28) throw new Error(`${label} varint exceeds uint32`);
      shift += 7;
    }
  }

  return { values, offset: cursor };
}

/** Per-axis XOR of each float32 bit pattern with the previous vertex on the same axis. */
export function float32XorDeltas(positions: readonly Float32Position[]) {
  const scratch = new DataView(new ArrayBuffer(4));
  const previous = [0, 0, 0];
  const deltas: number[] = [];
  for (const position of positions) {
    for (let axis = 0; axis < 3; axis += 1) {
      const component = position[axis];
      if (!Number.isFinite(component))
        throw new Error("mesh positions must contain finite coordinates");
      scratch.setFloat32(0, component, true);
      const bits = scratch.getUint32(0, true);
      deltas.push((bits ^ previous[axis]) >>> 0);
      previous[axis] = bits;
    }
  }
  return deltas;
}

export function positionsFromFloat32XorDeltas(
  deltas: readonly number[],
  count: number,
): Float32Position[] {
  if (deltas.length !== count * 3) throw new Error("float32 XOR delta count mismatch");
  const previous = [0, 0, 0];
  const scratch = new DataView(new ArrayBuffer(4));
  let offset = 0;
  return Array.from({ length: count }, () => {
    const position: Float32Position = [0, 0, 0];
    for (let axis = 0; axis < 3; axis += 1) {
      const bits = (previous[axis] ^ deltas[offset]) >>> 0;
      offset += 1;
      previous[axis] = bits;
      scratch.setUint32(0, bits, true);
      position[axis] = scratch.getFloat32(0, true);
    }
    return position;
  });
}

export function zigzagIndexDeltas(indices: readonly number[]) {
  let previous = 0;
  return indices.map((index) => {
    const delta = index - previous;
    previous = index;
    return delta >= 0 ? delta * 2 : -delta * 2 - 1;
  });
}

export function indicesFromZigzagDeltas(
  values: readonly number[],
  maxIndex: number,
  label: string,
) {
  let previous = 0;
  return values.map((zigzag) => {
    const delta = zigzag % 2 === 0 ? zigzag / 2 : -(zigzag + 1) / 2;
    const index = previous + delta;
    if (!Number.isInteger(index) || index < 0 || index > maxIndex) {
      throw new Error(`${label} index is outside its valid range`);
    }
    previous = index;
    return index;
  });
}
