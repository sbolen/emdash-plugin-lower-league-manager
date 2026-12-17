export type CrestMimeType = "image/png" | "image/jpeg" | "image/webp";

export const MAX_CREST_BYTES = 1024 * 1024;
export const MAX_CREST_DIMENSION = 2048;

export interface CrestDimensions {
  width: number;
  height: number;
}

function startsWithBytes(
  bytes: Uint8Array,
  signature: number[],
  offset = 0,
): boolean {
  if (bytes.length < offset + signature.length) {
    return false;
  }
  return signature.every((byte, index) => bytes[offset + index] === byte);
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    (((bytes[offset] ?? 0) << 24) |
      ((bytes[offset + 1] ?? 0) << 16) |
      ((bytes[offset + 2] ?? 0) << 8) |
      (bytes[offset + 3] ?? 0)) >>>
    0
  );
}

function readUint24LE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] ?? 0) |
      ((bytes[offset + 1] ?? 0) << 8) |
      ((bytes[offset + 2] ?? 0) << 16)) >>>
    0
  );
}

export function detectCrestDimensions(
  bytes: Uint8Array,
  mimeType: CrestMimeType,
): CrestDimensions | null {
  if (mimeType === "image/png") {
    if (
      bytes.length < 24 ||
      !startsWithBytes(bytes, [0x49, 0x48, 0x44, 0x52], 12)
    ) {
      return null;
    }
    const width = readUint32BE(bytes, 16);
    const height = readUint32BE(bytes, 20);
    return width > 0 && height > 0 ? { width, height } : null;
  }
  if (mimeType === "image/jpeg") {
    let offset = 2;
    while (offset + 1 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      while (offset < bytes.length && bytes[offset] === 0xff) {
        offset += 1;
      }
      const marker = bytes[offset];
      if (marker === undefined) {
        return null;
      }
      offset += 1;
      if (
        marker === 0x01 ||
        (marker >= 0xd0 && marker <= 0xd7) ||
        marker === 0xd8
      ) {
        continue;
      }
      if (marker === 0xd9 || marker === 0xda || offset + 1 >= bytes.length) {
        return null;
      }
      const segmentLength = readUint16BE(bytes, offset);
      if (segmentLength < 2) {
        return null;
      }
      const isStartOfFrame =
        marker >= 0xc0 &&
        marker <= 0xcf &&
        marker !== 0xc4 &&
        marker !== 0xc8 &&
        marker !== 0xcc;
      if (isStartOfFrame) {
        if (offset + 6 >= bytes.length) {
          return null;
        }
        const height = readUint16BE(bytes, offset + 3);
        const width = readUint16BE(bytes, offset + 5);
        return width > 0 && height > 0 ? { width, height } : null;
      }
      offset += segmentLength;
    }
    return null;
  }
  if (bytes.length < 30) {
    return null;
  }
  const chunkType = String.fromCharCode(
    bytes[12] ?? 0,
    bytes[13] ?? 0,
    bytes[14] ?? 0,
    bytes[15] ?? 0,
  );
  if (chunkType === "VP8X") {
    const width = 1 + readUint24LE(bytes, 24);
    const height = 1 + readUint24LE(bytes, 27);
    return width > 0 && height > 0 ? { width, height } : null;
  }
  if (chunkType === "VP8L" && bytes[20] === 0x2f) {
    const width = 1 + (((bytes[21] ?? 0) | ((bytes[22] ?? 0) << 8)) & 0x3fff);
    const height =
      1 +
      ((((bytes[22] ?? 0) >> 6) |
        ((bytes[23] ?? 0) << 2) |
        ((bytes[24] ?? 0) << 10)) &
        0x3fff);
    return width > 0 && height > 0 ? { width, height } : null;
  }
  if (
    chunkType === "VP8 " &&
    bytes[23] === 0x9d &&
    bytes[24] === 0x01 &&
    bytes[25] === 0x2a
  ) {
    const width = readUint16BE(bytes, 26) & 0x3fff;
    const height = readUint16BE(bytes, 28) & 0x3fff;
    return width > 0 && height > 0 ? { width, height } : null;
  }
  return null;
}

export function detectCrestMimeType(bytes: Uint8Array): CrestMimeType | null {
  if (
    startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  ) {
    return "image/png";
  }
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 12 &&
    startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWithBytes(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return "image/webp";
  }
  return null;
}

export interface CrestUpload {
  bytes: Uint8Array<ArrayBuffer>;
  mimeType: CrestMimeType;
}

export async function validateCrestUpload(
  value: FormDataEntryValue | null,
): Promise<{ upload: CrestUpload | null; error: string | null }> {
  if (!(value instanceof File) || value.size === 0) {
    return { upload: null, error: null };
  }
  if (value.size > MAX_CREST_BYTES) {
    return { upload: null, error: "Crest image must be 1 MB or smaller." };
  }
  const buffer = await value.arrayBuffer();
  const bytes = new Uint8Array(buffer) as Uint8Array<ArrayBuffer>;
  const mimeType = detectCrestMimeType(bytes);
  if (!mimeType) {
    return { upload: null, error: "Crest must be a PNG, JPEG, or WebP image." };
  }
  const dimensions = detectCrestDimensions(bytes, mimeType);
  if (!dimensions) {
    return {
      upload: null,
      error:
        "Could not read the crest image. Try another PNG, JPEG, or WebP file.",
    };
  }
  if (
    dimensions.width > MAX_CREST_DIMENSION ||
    dimensions.height > MAX_CREST_DIMENSION
  ) {
    return {
      upload: null,
      error: "Crest image must be 2048 pixels or smaller on each side.",
    };
  }
  return { upload: { bytes, mimeType }, error: null };
}

/**
 * Append a cache-busting version to a crest media URL. EmDash media URLs can
 * stay stable when an image is replaced, so the team's crest_updated_at value
 * is used as the version marker when one exists.
 */
export function versionedCrestUrl(
  url: string | null | undefined,
  updatedAt: string | null | undefined,
): string | null {
  if (!url) {
    return null;
  }
  if (!updatedAt) {
    return url;
  }
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}v=${encodeURIComponent(updatedAt)}`;
}
