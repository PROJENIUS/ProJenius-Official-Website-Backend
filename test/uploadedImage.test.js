import test from "node:test";
import assert from "node:assert/strict";
import { inspectUploadedImage } from "../src/shared/media/uploadedImage.js";

/* A minimal lossy WebP header: RIFF....WEBPVP8 , frame size 1600 x 1200. */
function webpLossy(width, height) {
  const buffer = Buffer.alloc(30);
  buffer.write("RIFF", 0, "ascii"); buffer.writeUInt32LE(22, 4); buffer.write("WEBP", 8, "ascii"); buffer.write("VP8 ", 12, "ascii");
  buffer.writeUInt32LE(10, 16); buffer.set([0x9d, 0x01, 0x2a], 23); buffer.writeUInt16LE(width, 26); buffer.writeUInt16LE(height, 28);
  return buffer;
}

/* Lossless WebP (VP8L): 14-bit width-1 and height-1 after the 0x2f signature. */
function webpLossless(width, height) {
  const buffer = Buffer.alloc(30);
  buffer.write("RIFF", 0, "ascii"); buffer.writeUInt32LE(22, 4); buffer.write("WEBP", 8, "ascii"); buffer.write("VP8L", 12, "ascii");
  buffer.writeUInt32LE(10, 16); buffer[20] = 0x2f; buffer.writeUInt32LE(((height - 1) << 14) | (width - 1), 21);
  return buffer;
}

const file = (buffer, originalname, mimetype) => ({ buffer, size: buffer.length, originalname, mimetype });

test("WebP uploads are accepted whatever label the browser gives them", () => {
  for (const mimetype of ["image/webp", "application/octet-stream", ""]) {
    const result = inspectUploadedImage(file(webpLossy(1600, 1200), "cover.webp", mimetype));
    assert.deepEqual(result, { mime: "image/webp", ext: "webp", width: 1600, height: 1200 }, mimetype || "(empty)");
  }
  assert.deepEqual(inspectUploadedImage(file(webpLossless(1200, 900), "Poster.WEBP", "image/webp")), { mime: "image/webp", ext: "webp", width: 1200, height: 900 });
});

test("a photo with the wrong extension is stored as what it really is", () => {
  const result = inspectUploadedImage(file(webpLossy(1600, 1200), "photo.jpg", "image/jpeg"));
  assert.equal(result.ext, "webp");
  assert.equal(result.mime, "image/webp");
});

test("files that are not images are still refused", () => {
  assert.match(inspectUploadedImage(file(Buffer.from("MZ this is not an image file"), "cover.webp", "image/webp")).error, /PNG, JPEG or WebP/);
  assert.match(inspectUploadedImage(file(Buffer.from("RIFF\0\0\0\0AVI LIST"), "clip.webp", "image/webp")).error, /PNG, JPEG or WebP/);
});
