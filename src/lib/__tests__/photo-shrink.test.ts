// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fitWithin, formatFileSize, preparePhoto, shrinkPhoto, SHRINK_ABOVE_BYTES } from "@/lib/photos";

const MB = 1024 * 1024;
const fileOf = (type: string, bytes: number, name = "fridge.png") => new File([new Uint8Array(bytes)], name, { type, lastModified: 1 });

/** Fake browser image support: a decoded photo of the given size, and an encoder whose output size is chosen per quality. */
function fakeBrowser(width: number, height: number, encodedBytes: (quality: number, w: number, h: number) => number | null) {
  const close = vi.fn();
  const createImageBitmap = vi.fn(async () => ({ width, height, close }));
  vi.stubGlobal("createImageBitmap", createImageBitmap);
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => ({ fillStyle: "", fillRect: vi.fn(), drawImage }) as unknown as CanvasRenderingContext2D);
  const toBlob = vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, callback, _type, quality) {
    const bytes = encodedBytes(quality as number, this.width, this.height);
    callback(bytes === null ? null : new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }));
  });
  return { createImageBitmap, drawImage, toBlob, close };
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("fitWithin", () => {
  it("scales the longest side down to the limit and keeps the aspect ratio", () => {
    expect(fitWithin(4032, 3024, 2048)).toEqual({ width: 2048, height: 1536 });
    expect(fitWithin(3024, 4032, 2048)).toEqual({ width: 1536, height: 2048 });
  });

  it("never enlarges a photo that already fits", () => {
    expect(fitWithin(1200, 800, 2048)).toEqual({ width: 1200, height: 800 });
    expect(fitWithin(2048, 2048, 2048)).toEqual({ width: 2048, height: 2048 });
  });
});

describe("formatFileSize", () => {
  it("shows MB with one decimal and KB rounded", () => {
    expect(formatFileSize(8.4 * MB)).toBe("8.4 MB");
    expect(formatFileSize(640 * 1024)).toBe("640 KB");
    expect(formatFileSize(10)).toBe("1 KB");
  });
});

describe("shrinkPhoto", () => {
  it("leaves a small photo unchanged without decoding it", async () => {
    const browser = fakeBrowser(4032, 3024, () => 100);
    const file = fileOf("image/jpeg", SHRINK_ABOVE_BYTES);
    const result = await shrinkPhoto(file);
    expect(result).toEqual({ file, resized: false, originalSize: file.size });
    expect(browser.createImageBitmap).not.toHaveBeenCalled();
  });

  it("leaves unsupported file types for validation to reject", async () => {
    const browser = fakeBrowser(100, 100, () => 100);
    const file = fileOf("application/pdf", 8 * MB, "scan.pdf");
    expect((await shrinkPhoto(file)).file).toBe(file);
    expect(browser.createImageBitmap).not.toHaveBeenCalled();
  });

  it("resizes a large phone photo to at most 2048 px as an upright JPEG", async () => {
    const browser = fakeBrowser(4032, 3024, () => 900 * 1024);
    const result = await shrinkPhoto(fileOf("image/png", 8 * MB, "IMG_0042.PNG"));
    expect(result.resized).toBe(true);
    expect(result.originalSize).toBe(8 * MB);
    expect(result.file.type).toBe("image/jpeg");
    expect(result.file.name).toBe("IMG_0042.jpg");
    expect(result.file.size).toBe(900 * 1024);
    expect(browser.createImageBitmap).toHaveBeenCalledWith(expect.any(File), { imageOrientation: "from-image" });
    expect(browser.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 2048, 1536);
    expect(browser.toBlob).toHaveBeenCalledTimes(1);
    expect(browser.close).toHaveBeenCalled();
  });

  it("lowers quality and size until the photo fits 5 MB", async () => {
    // Only the 1280 px attempt fits.
    const browser = fakeBrowser(8000, 6000, (_q, w) => (w > 1280 ? 6 * MB : 3 * MB));
    const result = await shrinkPhoto(fileOf("image/jpeg", 20 * MB));
    expect(result.file.size).toBe(3 * MB);
    expect(browser.toBlob).toHaveBeenCalledTimes(4);
    expect(browser.drawImage).toHaveBeenLastCalledWith(expect.anything(), 0, 0, 1280, 960);
  });

  it("keeps the original when re-encoding would not make it smaller", async () => {
    fakeBrowser(1000, 800, () => 3 * MB);
    const file = fileOf("image/jpeg", 2 * MB);
    expect(await shrinkPhoto(file)).toEqual({ file, resized: false, originalSize: file.size });
  });

  it("keeps the original when the browser cannot decode the photo", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => { throw new Error("unsupported"); }));
    const file = fileOf("image/webp", 8 * MB);
    expect((await shrinkPhoto(file)).file).toBe(file);
  });

  it("keeps the original when the browser has no image decoding", async () => {
    vi.stubGlobal("createImageBitmap", undefined);
    const file = fileOf("image/jpeg", 8 * MB);
    expect((await shrinkPhoto(file)).resized).toBe(false);
  });
});

describe("preparePhoto", () => {
  beforeEach(() => fakeBrowser(4032, 3024, () => 1.2 * MB));

  it("describes a resized photo with its new and original size", async () => {
    const result = await preparePhoto(fileOf("image/jpeg", 8.4 * MB, "fridge.jpeg"));
    expect(result).toMatchObject({ valid: true, description: "fridge.jpg · 1.2 MB (resized from 8.4 MB)" });
  });

  it("describes a small photo without resizing it", async () => {
    const result = await preparePhoto(fileOf("image/png", 300 * 1024, "sink.png"));
    expect(result).toMatchObject({ valid: true, description: "sink.png · 300 KB" });
  });

  it("rejects an unsupported type, and a photo still over 5 MB after resizing", async () => {
    expect(await preparePhoto(fileOf("text/plain", 10, "notes.txt"))).toEqual({ valid: false, message: "Attach a JPEG, PNG or WebP image." });
    vi.unstubAllGlobals();
    vi.stubGlobal("createImageBitmap", vi.fn(async () => { throw new Error("unsupported"); }));
    expect(await preparePhoto(fileOf("image/jpeg", 6 * MB))).toMatchObject({ valid: false, message: expect.stringMatching(/still over 5 MB/) });
  });
});
