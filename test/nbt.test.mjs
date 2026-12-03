import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readNbt, NbtError, TAG } from '../src/nbt/reader.js';
import { writeNbt, t } from './helpers/nbt-writer.mjs';

test('reads every tag type', () => {
  const bytes = writeNbt(t.compound({
    b: t.byte(-5), s: t.short(-1234), i: t.int(123456789), l: t.long(-9007199254740993n),
    f: t.float(1.5), d: t.double(Math.PI), str: t.string('héllo ✓'),
    ba: t.byteArray([1, -2, 3]), ia: t.intArray([1, -1, 2147483647]), la: t.longArray([1, -2]),
    li: t.list(TAG.Int, [4, 5, 6]), ls: t.list(TAG.String, ['a', 'b']),
    lc: t.list(TAG.Compound, [t.compound({ x: t.byte(1) })]),
    empty: t.list(TAG.End, []),
    nested: t.compound({ deep: t.compound({ v: t.short(7) }) }),
  }), 'root');
  const { name, type, value } = readNbt(bytes);
  assert.equal(name, 'root');
  assert.equal(type, TAG.Compound);
  assert.equal(value.b, -5);
  assert.equal(value.s, -1234);
  assert.equal(value.i, 123456789);
  assert.equal(value.l, -9007199254740993n);
  assert.equal(value.f, 1.5);
  assert.equal(value.d, Math.PI);
  assert.equal(value.str, 'héllo ✓');
  assert.deepEqual([...value.ba], [1, -2, 3]);
  assert.ok(value.ia instanceof Int32Array);
  assert.deepEqual([...value.ia], [1, -1, 2147483647]);
  assert.deepEqual([...value.la], [1n, -2n]);
  assert.ok(value.li instanceof Int32Array, 'list of Int becomes Int32Array');
  assert.deepEqual([...value.li], [4, 5, 6]);
  assert.deepEqual(value.ls, ['a', 'b']);
  assert.deepEqual(value.lc, [{ x: 1 }]);
  assert.deepEqual(value.empty, []);
  assert.equal(value.nested.deep.v, 7);
});

test('accepts ArrayBuffer and offset Uint8Array views', () => {
  const bytes = writeNbt(t.compound({ i: t.int(42) }));
  assert.equal(readNbt(bytes.slice().buffer).value.i, 42);
  const padded = new Uint8Array(bytes.length + 3);
  padded.set(bytes, 3);
  assert.equal(readNbt(padded.subarray(3)).value.i, 42);
});

test('truncated file gives a clear error at every cut point', () => {
  const bytes = writeNbt(t.compound({ s: t.string('abc'), li: t.list(TAG.Int, [1, 2, 3]) }));
  for (let cut = 0; cut < bytes.length; cut++) {
    assert.throws(() => readNbt(bytes.subarray(0, cut)), NbtError, `cut at ${cut}`);
  }
});

test('rejects bad root and unknown tags', () => {
  assert.throws(() => readNbt(new Uint8Array([0])), /Unknown root tag/);
  assert.throws(() => readNbt(new Uint8Array([99, 0, 0])), /Unknown root tag/);
  // compound containing tag type 42
  assert.throws(() => readNbt(new Uint8Array([10, 0, 0, 42, 1, 0, 0x61])), /Unknown tag type 42/);
});

test('rejects absurd lengths without allocating', () => {
  // root compound, child IntArray "a" with length 0x7fffffff
  const bytes = new Uint8Array([10, 0, 0, 11, 1, 0, 0x61, 0xff, 0xff, 0xff, 0x7f]);
  assert.throws(() => readNbt(bytes), /larger than the file/);
  const list = new Uint8Array([10, 0, 0, 9, 1, 0, 0x61, 3, 0xff, 0xff, 0xff, 0x7f]);
  assert.throws(() => readNbt(list), /larger than the file/);
});
