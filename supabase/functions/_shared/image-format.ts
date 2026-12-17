function matches(bytes: Uint8Array, position: number, ascii: string) {
  return [...ascii].every((character, offset) => bytes[position + offset] === character.charCodeAt(0));
}

export function imageDimensions(bytes: Uint8Array, mime: string): [number, number] {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mime === 'image/png' && data.getBigUint64(0) === 0x89504e470d0a1a0an && matches(bytes,12,'IHDR')) {
    for (let offset = 8; offset + 12 <= bytes.length;) {
      const length = data.getUint32(offset);
      if (offset + length + 12 > bytes.length || matches(bytes,offset + 4,'acTL')) break;
      if (matches(bytes,offset + 4,'IEND')) return [data.getUint32(16), data.getUint32(20)];
      offset += length + 12;
    }
  }
  if (mime === 'image/jpeg' && data.getUint16(0) === 0xffd8) {
    for (let offset = 2; offset + 4 < bytes.length;) {
      if (bytes[offset++] !== 255) break;
      while (bytes[offset] === 255) offset++;
      const marker = bytes[offset++];
      if (offset + 7 > bytes.length || marker === 0xd9 || marker === 0xda) break;
      const size = data.getUint16(offset);
      if (size < 2 || offset + size > bytes.length) break;
      if ([0xc0,0xc1,0xc2].includes(marker) && size >= 8) {
        return [data.getUint16(offset + 5), data.getUint16(offset + 3)];
      }
      offset += size;
    }
  }
  if (mime === 'image/webp' && matches(bytes,0,'RIFF') && matches(bytes,8,'WEBP') &&
      data.getUint32(4,true) + 8 === bytes.length) {
    if (matches(bytes,12,'VP8X') && !(bytes[20] & 2)) {
      const dimension = (at: number) => 1 + bytes[at] + (bytes[at + 1] << 8) + (bytes[at + 2] << 16);
      return [dimension(24),dimension(27)];
    }
    if (matches(bytes,12,'VP8 ') && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      return [data.getUint16(26,true) & 0x3fff,data.getUint16(28,true) & 0x3fff];
    }
    if (matches(bytes,12,'VP8L') && bytes[20] === 0x2f) {
      const packed = data.getUint32(21,true);
      return [1 + (packed & 0x3fff),1 + ((packed >> 14) & 0x3fff)];
    }
  }
  throw new Error('Unsupported or animated image.');
}
