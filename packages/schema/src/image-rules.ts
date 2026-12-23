/** Reads type and size from the first bytes of a PNG, JPEG or WebP file. Nothing is decoded. */
export type ImageMime = 'image/png' | 'image/jpeg' | 'image/webp';

export interface ImageInfo {
  mime: ImageMime;
  width: number;
  height: number;
}

function ascii(b: Uint8Array, at: number, text: string): boolean {
  for (let i = 0; i < text.length; i += 1) if (b[at + i] !== text.charCodeAt(i)) return false;
  return true;
}

export function readImageInfo(b: Uint8Array): ImageInfo | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length >= 24 && v.getUint32(0) === 0x89504e47 && v.getUint32(4) === 0x0d0a1a0a) {
    if (!ascii(b, 12, 'IHDR')) return null;
    return { mime: 'image/png', width: v.getUint32(16), height: v.getUint32(20) };
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let at = 2;
    while (at + 9 < b.length) {
      if (b[at] !== 0xff) return null;
      const marker = b[at + 1]!;
      if (marker === 0xff) {
        at += 1;
        continue;
      }
      // Markers without a length may not stand here. Skipping them wrongly would land on made-up data.
      if (marker <= 0x01 || (marker >= 0xd0 && marker <= 0xda)) return null;
      const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
      if (isFrame) return { mime: 'image/jpeg', width: v.getUint16(at + 7), height: v.getUint16(at + 5) };
      const size = v.getUint16(at + 2);
      if (size < 2) return null;
      at += 2 + size;
    }
    return null;
  }
  if (b.length >= 30 && ascii(b, 0, 'RIFF') && ascii(b, 8, 'WEBP')) {
    const mime = 'image/webp';
    if (ascii(b, 12, 'VP8X')) {
      const u24 = (i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16);
      return { mime, width: u24(24) + 1, height: u24(27) + 1 };
    }
    if (ascii(b, 12, 'VP8L')) {
      const bits = v.getUint32(21, true);
      return { mime, width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    if (ascii(b, 12, 'VP8 ')) {
      return { mime, width: v.getUint16(26, true) & 0x3fff, height: v.getUint16(28, true) & 0x3fff };
    }
  }
  return null;
}
