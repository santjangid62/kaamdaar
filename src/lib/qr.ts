/**
 * Dependency-free QR Code encoder (byte mode, error correction level L,
 * versions 1–10) and a small grayscale PNG writer.
 *
 * Used for UPI payment QRs that carry the exact payable amount, and by the
 * provider-QR seed script. No external packages are required.
 */
import { deflateSync } from "node:zlib";

type BlockSpec = { count: number; total: number; data: number };

// Reed–Solomon block layout for error-correction level L (versions 1–10).
const RS_BLOCKS_L: Record<number, BlockSpec[]> = {
  1: [{ count: 1, total: 26, data: 19 }],
  2: [{ count: 1, total: 44, data: 34 }],
  3: [{ count: 1, total: 70, data: 55 }],
  4: [{ count: 1, total: 100, data: 80 }],
  5: [{ count: 1, total: 134, data: 108 }],
  6: [{ count: 2, total: 86, data: 68 }],
  7: [{ count: 2, total: 98, data: 78 }],
  8: [{ count: 2, total: 121, data: 97 }],
  9: [{ count: 2, total: 146, data: 116 }],
  10: [{ count: 2, total: 86, data: 68 }, { count: 2, total: 87, data: 69 }],
};

const ALIGN_POS: Record<number, number[]> = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
};

const MAX_VERSION = 10;
const EC_LEVEL_L_BITS = 1; // format bits for L = 01

/* ── GF(256) arithmetic for Reed–Solomon ─────────────────────────── */

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) EXP[i] = EXP[i - 255];
}

function gfMul(a: number, b: number): number {
  return a && b ? EXP[LOG[a] + LOG[b]] : 0;
}

function rsGenerator(degree: number): number[] {
  let gen = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array<number>(gen.length + 1).fill(0);
    for (let j = 0; j < gen.length; j += 1) {
      next[j] ^= gen[j];
      next[j + 1] ^= gfMul(gen[j], EXP[i]);
    }
    gen = next;
  }
  return gen;
}

function rsRemainder(data: number[], ecCount: number): number[] {
  const gen = rsGenerator(ecCount);
  const work = [...data, ...new Array<number>(ecCount).fill(0)];
  for (let i = 0; i < data.length; i += 1) {
    const coef = work[i];
    if (!coef) continue;
    for (let j = 0; j < ecCount; j += 1) {
      work[i + 1 + j] ^= gfMul(gen[j + 1], coef);
    }
  }
  return work.slice(data.length);
}

/* ── bit stream + codewords ──────────────────────────────────────── */

function chooseVersion(byteLength: number): number {
  for (let version = 1; version <= MAX_VERSION; version += 1) {
    const capacityBytes = RS_BLOCKS_L[version].reduce((sum, s) => sum + s.count * s.data, 0);
    const countBits = version <= 9 ? 8 : 16;
    const neededBits = 4 + countBits + byteLength * 8;
    if (neededBits <= capacityBytes * 8) return version;
  }
  throw new Error("QR payload is too large");
}

const getBit = (value: number, index: number): boolean => ((value >>> index) & 1) !== 0;

function buildCodewords(bytes: Uint8Array, version: number): number[] {
  const specs = RS_BLOCKS_L[version];
  const capacity = specs.reduce((sum, s) => sum + s.count * s.data, 0);
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i -= 1) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4); // byte mode
  push(bytes.length, version <= 9 ? 8 : 16);
  for (const byte of bytes) push(byte, 8);

  const capacityBits = capacity * 8;
  for (let i = 0; i < 4 && bits.length < capacityBits; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const dataCodewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let value = 0;
    for (let j = 0; j < 8; j += 1) value = (value << 1) | bits[i + j];
    dataCodewords.push(value);
  }
  for (let pad = 0; dataCodewords.length < capacity; pad += 1) {
    dataCodewords.push(pad % 2 === 0 ? 0xec : 0x11);
  }

  const dataBlocks: number[][] = [];
  const ecBlocks: number[][] = [];
  let offset = 0;
  for (const spec of specs) {
    for (let i = 0; i < spec.count; i += 1) {
      const block = dataCodewords.slice(offset, offset + spec.data);
      offset += spec.data;
      dataBlocks.push(block);
      ecBlocks.push(rsRemainder(block, spec.total - spec.data));
    }
  }
  const out: number[] = [];
  const maxData = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxData; i += 1) {
    for (const block of dataBlocks) if (i < block.length) out.push(block[i]);
  }
  const maxEc = Math.max(...ecBlocks.map((b) => b.length));
  for (let i = 0; i < maxEc; i += 1) {
    for (const block of ecBlocks) if (i < block.length) out.push(block[i]);
  }
  return out;
}

/* ── matrix construction ─────────────────────────────────────────── */

function buildMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  const version = chooseVersion(bytes.length);
  const codewords = buildCodewords(bytes, version);
  const size = 17 + 4 * version;
  const modules: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const isFunction: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));

  // setFunction(x=col, y=row)
  const setFunction = (x: number, y: number, dark: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    modules[y][x] = dark;
    isFunction[y][x] = true;
  };

  // timing patterns
  for (let i = 0; i < size; i += 1) {
    setFunction(6, i, i % 2 === 0);
    setFunction(i, 6, i % 2 === 0);
  }
  // finder patterns + separators
  const drawFinder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        setFunction(cx + dx, cy + dy, dist !== 2 && dist !== 4);
      }
    }
  };
  drawFinder(3, 3);
  drawFinder(size - 4, 3);
  drawFinder(3, size - 4);

  // alignment patterns
  const positions = ALIGN_POS[version];
  for (let i = 0; i < positions.length; i += 1) {
    for (let j = 0; j < positions.length; j += 1) {
      if (
        (i === 0 && j === 0) ||
        (i === 0 && j === positions.length - 1) ||
        (i === positions.length - 1 && j === 0)
      ) continue;
      const cx = positions[i];
      const cy = positions[j];
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          setFunction(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }

  // reserve format areas + dark module
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      setFunction(8, i, false);
      setFunction(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i += 1) setFunction(size - 1 - i, 8, false);
  for (let i = 0; i < 8; i += 1) setFunction(8, size - 1 - i, false);
  setFunction(8, size - 8, true); // fixed dark module

  // version info (versions >= 7)
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i += 1) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (version << 12) | rem;
    for (let i = 0; i < 18; i += 1) {
      const bit = getBit(bits, i);
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunction(a, b, bit);
      setFunction(b, a, bit);
    }
  }

  // place data bits in zig-zag columns
  let bitIndex = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      for (let j = 0; j < 2; j += 1) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFunction[y][x] && bitIndex < totalBits) {
          const byte = codewords[bitIndex >>> 3];
          modules[y][x] = getBit(byte, 7 - (bitIndex & 7));
          bitIndex += 1;
        }
      }
    }
  }

  // mask pattern 0: (row + col) % 2 === 0
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (!isFunction[y][x] && (x + y) % 2 === 0) modules[y][x] = !modules[y][x];
    }
  }

  // format info (EC level L, mask 0)
  const formatData = (EC_LEVEL_L_BITS << 3) | 0;
  let rem = formatData;
  for (let i = 0; i < 10; i += 1) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  const formatBits = ((formatData << 10) | rem) ^ 0x5412;
  for (let i = 0; i <= 5; i += 1) setFunction(8, i, getBit(formatBits, i));
  setFunction(8, 7, getBit(formatBits, 6));
  setFunction(8, 8, getBit(formatBits, 7));
  setFunction(7, 8, getBit(formatBits, 8));
  for (let i = 9; i < 15; i += 1) setFunction(14 - i, 8, getBit(formatBits, i));
  for (let i = 0; i < 8; i += 1) setFunction(size - 1 - i, 8, getBit(formatBits, i));
  for (let i = 8; i < 15; i += 1) setFunction(8, size - 15 + i, getBit(formatBits, i));
  setFunction(8, size - 8, true);

  return modules;
}

/* ── PNG writer (8-bit grayscale) ────────────────────────────────── */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, 4, "ascii");
  Buffer.from(data).copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, 8 + data.length)), 8 + data.length);
  return chunk;
}

/** Encode `text` as a QR PNG. `scale` is pixels per module, `margin` in modules. */
export function qrPng(text: string, scale = 8, margin = 4): Buffer {
  const modules = buildMatrix(text);
  const count = modules.length;
  const size = (count + margin * 2) * scale;
  const raw = Buffer.alloc((size + 1) * size, 255);
  for (let py = 0; py < size; py += 1) {
    const rowStart = py * (size + 1);
    raw[rowStart] = 0; // filter: none
    const my = Math.floor(py / scale) - margin;
    for (let px = 0; px < size; px += 1) {
      const mx = Math.floor(px / scale) - margin;
      if (my >= 0 && my < count && mx >= 0 && mx < count && modules[my][mx]) {
        raw[rowStart + 1 + px] = 0;
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // grayscale
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", new Uint8Array(0)),
  ]);
}

/** Standard UPI intent link for a provider payment. */
export function upiPaymentUri(input: { upiId: string; name: string; amount?: number; note?: string }): string {
  const parts = [
    `pa=${encodeURIComponent(input.upiId)}`,
    `pn=${encodeURIComponent(input.name || "Kaamdaar Provider")}`,
  ];
  if (typeof input.amount === "number" && Number.isFinite(input.amount) && input.amount > 0) {
    parts.push(`am=${input.amount.toFixed(2)}`);
  }
  parts.push("cu=INR");
  if (input.note) parts.push(`tn=${encodeURIComponent(input.note)}`);
  return `upi://pay?${parts.join("&")}`;
}
