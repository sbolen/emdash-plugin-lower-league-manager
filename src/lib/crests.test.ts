import { describe, expect, it } from "vitest";
import {
  detectCrestDimensions,
  detectCrestMimeType,
  MAX_CREST_BYTES,
  MAX_CREST_DIMENSION,
  validateCrestUpload,
  versionedCrestUrl,
} from "./crests";

function pngHeader(width: number, height: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(24);
  bytes.set([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    0x49, 0x48, 0x44, 0x52,
  ]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

const pngBytes = pngHeader(1, 1);
const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00]);
const webpBytes = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x00,
]);

describe("crest image helpers", () => {
  it("detects PNG, JPEG, and WebP signatures", () => {
    expect(detectCrestMimeType(pngBytes)).toBe("image/png");
    expect(detectCrestMimeType(jpegBytes)).toBe("image/jpeg");
    expect(detectCrestMimeType(webpBytes)).toBe("image/webp");
    expect(
      detectCrestMimeType(new Uint8Array([0x47, 0x49, 0x46, 0x38])),
    ).toBeNull();
    expect(detectCrestMimeType(new Uint8Array())).toBeNull();
  });

  it("reads image dimensions for PNG, JPEG, and WebP", () => {
    expect(detectCrestDimensions(pngBytes, "image/png")).toEqual({
      width: 1,
      height: 1,
    });
    const jpegWithFrame = new Uint8Array([
      0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x00, 0x02, 0x00,
    ]);
    expect(detectCrestDimensions(jpegWithFrame, "image/jpeg")).toEqual({
      width: 512,
      height: 256,
    });
    const webp = new Uint8Array(30);
    webp.set([
      0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    webp.set([0x56, 0x50, 0x38, 0x58], 12);
    webp.set([0x57, 0x02, 0x00, 0x1f, 0x03, 0x00], 24);
    expect(detectCrestDimensions(webp, "image/webp")).toEqual({
      width: 600,
      height: 800,
    });
  });

  it("validates uploaded files by size, magic bytes, and dimensions", async () => {
    const missing = await validateCrestUpload(null);
    expect(missing).toEqual({ upload: null, error: null });

    const png = new File([pngBytes], "crest.png", { type: "image/png" });
    const valid = await validateCrestUpload(png);
    expect(valid.error).toBeNull();
    expect(valid.upload?.mimeType).toBe("image/png");

    const fakeImage = new File(["not an image"], "crest.png", {
      type: "image/png",
    });
    const invalid = await validateCrestUpload(fakeImage);
    expect(invalid.upload).toBeNull();
    expect(invalid.error).toBe("Crest must be a PNG, JPEG, or WebP image.");

    const hugeDimensions = new File(
      [pngHeader(MAX_CREST_DIMENSION + 1, 100)],
      "huge.png",
      {
        type: "image/png",
      },
    );
    const huge = await validateCrestUpload(hugeDimensions);
    expect(huge.upload).toBeNull();
    expect(huge.error).toBe(
      "Crest image must be 2048 pixels or smaller on each side.",
    );

    const tooLarge = new File(
      [new Uint8Array(MAX_CREST_BYTES + 1)],
      "big.png",
      {
        type: "image/png",
      },
    );
    const big = await validateCrestUpload(tooLarge);
    expect(big.error).toBe("Crest image must be 1 MB or smaller.");
  });

  it("builds a versioned crest URL only when a crest exists", () => {
    expect(
      versionedCrestUrl(
        "/_emdash/api/media/file/crest.png",
        "2026-12-16T20:45:00.000Z",
      ),
    ).toBe("/_emdash/api/media/file/crest.png?v=2026-12-16T20%3A45%3A00.000Z");
    expect(
      versionedCrestUrl(
        "/_emdash/api/media/file/crest.png?width=64",
        "2026-12-16T20:45:00.000Z",
      ),
    ).toBe(
      "/_emdash/api/media/file/crest.png?width=64&v=2026-12-16T20%3A45%3A00.000Z",
    );
    expect(versionedCrestUrl(null, "2026-12-16T20:45:00.000Z")).toBeNull();
    expect(versionedCrestUrl("/_emdash/api/media/file/crest.png", null)).toBe(
      "/_emdash/api/media/file/crest.png",
    );
  });
});
