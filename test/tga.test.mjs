import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeTga } from '../src/preview/tga.js';

/** 2×2 32-bit TGA, BGRA pixels given bottom row first (the default TGA order). */
function tga(pixelsBottomUp, { rle = false } = {}) {
  const head = new Uint8Array(18);
  head[2] = rle ? 10 : 2; head[12] = 2; head[14] = 2; head[16] = 32; head[17] = 8;
  let body;
  if (!rle) body = pixelsBottomUp.flat();
  else body = pixelsBottomUp.flatMap(p => [0, ...p]); // one raw packet per pixel
  return Uint8Array.from([...head, ...body]);
}

test('TGA: bottom-up BGRA → top-down RGBA, raw and RLE', () => {
  const px = [[0, 0, 255, 255], [0, 255, 0, 255], [255, 0, 0, 128], [9, 9, 9, 0]]; // red, green / blue(½), clear
  for (const rle of [false, true]) {
    const { width, height, data } = decodeTga(tga(px, { rle }));
    assert.equal(width, 2); assert.equal(height, 2);
    // top row in output = last row in file
    assert.deepEqual([...data.subarray(0, 4)], [0, 0, 255, 128], 'top-left is the blue pixel');
    assert.deepEqual([...data.subarray(8, 12)], [255, 0, 0, 255], 'bottom-left is the red pixel');
  }
  assert.throws(() => decodeTga(new Uint8Array(5)), /too short/);
});
