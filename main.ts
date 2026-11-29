// The World in One Day: 28 November 2026 front page — entry program.
//
// What this does: the front page is typeset in frontpage.html and rendered to
// entry.png (a whole PNG, 1024x1024, under 1 MiB). This program copies that
// picture to /output/entry.png, the file the gate reads. It first measures the
// picture against the gate's limits and names any limit it breaks on stderr,
// so a local run shows the problem before the entry is submitted. On success
// it logs the picture's size, so the run leaves a trace of what was copied.
//
// Local run: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { copyFileSync, fstatSync, openSync, readSync, closeSync } from 'node:fs';
import { join } from 'node:path';

const PICTURE = new URL('./entry.png', import.meta.url);
const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const MAX_BYTES = 1048576;
const MAX_SIDE = 1024;

const measured = measurePicture(PICTURE);
if (measured.problems.length > 0) {
  for (const p of measured.problems) console.error(p);
} else {
  const dims = measured.dims === null ? 'unknown size' : `${measured.dims.width}x${measured.dims.height} pixels`;
  console.error(`entry.png ok: ${measured.bytes.toLocaleString('en-US')} bytes, ${dims}, within the gate limits`);
}
copyFileSync(PICTURE, join(OUT_DIR, 'entry.png'));

// One read of the picture's first bytes: its byte count, its pixel size when
// the bytes are a PNG or a JPEG, and every gate limit it breaks, if any.
function measurePicture(file: URL): {
  bytes: number;
  dims: { width: number; height: number } | null;
  problems: string[];
} {
  const fd = openSync(file, 'r');
  let bytes: number;
  let head: Buffer;
  try {
    bytes = fstatSync(fd).size;
    head = Buffer.alloc(Math.min(bytes, 4 * 1024 * 1024));
    head = head.subarray(0, readSync(fd, head, 0, head.length, 0));
  } finally {
    closeSync(fd);
  }
  const name = file.pathname.slice(file.pathname.lastIndexOf('/') + 1);
  const dims = pictureDimensions(head);
  const problems: string[] = [];
  if (bytes > MAX_BYTES) {
    problems.push(`picture cap: ${name} is ${bytes.toLocaleString('en-US')} bytes (max ${MAX_BYTES.toLocaleString('en-US')})`);
  }
  if (dims === null) {
    problems.push(`picture: ${name} is neither a PNG nor a JPEG whose size can be read (by its first bytes, whatever its name says)`);
  } else if (dims.width > MAX_SIDE || dims.height > MAX_SIDE) {
    problems.push(`picture cap: ${name} is ${dims.width}x${dims.height} pixels (max ${MAX_SIDE}x${MAX_SIDE})`);
  }
  return { bytes, dims, problems };
}

// Width and height from a PNG's IHDR or a JPEG's first frame header, or null
// when the bytes are neither format.
function pictureDimensions(b: Uint8Array): { width: number; height: number } | null {
  const u16 = (at: number): number => (b[at]! << 8) | b[at + 1]!;
  const u32 = (at: number): number => ((b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!) >>> 0;
  const pngMagic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length >= 24 && pngMagic.every((v, i) => b[i] === v) && String.fromCharCode(...b.subarray(12, 16)) === 'IHDR') {
    return { width: u32(16), height: u32(20) };
  }
  if (b.length < 3 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null;
  let at = 2;
  while (at + 9 <= b.length && b[at] === 0xff) {
    const marker = b[at + 1]!;
    if (marker === 0xff) at += 1;
    else if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) at += 2;
    else if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { width: u16(at + 7), height: u16(at + 5) };
    } else if (marker === 0xd9 || marker === 0xda) return null;
    else at += 2 + u16(at + 2);
  }
  return null;
}
