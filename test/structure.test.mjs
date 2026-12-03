import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseStructure, blockAt, indexOf, countBlocks, StructureError } from '../src/structure/parse.js';
import { makeStructure, t } from './helpers/nbt-writer.mjs';

const palette = [
  { name: 'minecraft:air' },
  { name: 'minecraft:oak_planks' },
  { name: 'minecraft:oak_log', states: { pillar_axis: t.string('y') } },
];

test('parses size, origin, palette and positions (Z fastest)', () => {
  // 2×3×4; log at (1,2,3), planks on the floor, void elsewhere
  const bytes = makeStructure([2, 3, 4], palette, (x, y, z) => (x === 1 && y === 2 && z === 3 ? 2 : y === 0 ? 1 : -1));
  const s = parseStructure(bytes);
  assert.deepEqual(s.size, [2, 3, 4]);
  assert.deepEqual(s.origin, [10, 64, -20]);
  assert.equal(s.palette.length, 3);
  assert.equal(s.palette[2].states.pillar_axis, 'y');
  assert.equal(s.blocks.length, 24);
  assert.equal(indexOf(s, 1, 2, 3), 23);
  assert.equal(blockAt(s, 1, 2, 3)?.name, 'minecraft:oak_log');
  assert.equal(blockAt(s, 0, 0, 0)?.name, 'minecraft:oak_planks');
  assert.equal(blockAt(s, 0, 1, 0), null);
  assert.equal(countBlocks(s), 2 * 4 + 1);
  assert.ok(s.waterlogged);
  assert.equal(s.waterlogged.every(v => v === -1), true);
});

test('air and structure_void are not counted', () => {
  const pal = [{ name: 'minecraft:air' }, { name: 'minecraft:structure_void' }, { name: 'minecraft:stone' }];
  const s = parseStructure(makeStructure([3, 1, 1], pal, x => x));
  assert.equal(countBlocks(s), 1);
});

test('keeps waterlog layer', () => {
  const pal = [{ name: 'minecraft:oak_slab' }, { name: 'minecraft:water' }];
  const s = parseStructure(makeStructure([1, 1, 2], pal, () => 0, { waterlog: (x, y, z) => (z === 1 ? 1 : -1) }));
  assert.deepEqual([...s.waterlogged], [-1, 1]);
});

test('clear errors for wrong files', () => {
  assert.throws(() => parseStructure(new Uint8Array([0x1f, 0x8b, 8, 0])), /Java Edition/);
  assert.throws(() => parseStructure(new Uint8Array([1, 2, 3])), StructureError);
  assert.throws(() => parseStructure(new Uint8Array(0)), /Not a valid/);
  const ok = makeStructure([1, 1, 1], palette, () => 1);
  assert.throws(() => parseStructure(ok.subarray(0, ok.length - 5)), /Not a valid/);
});

test('rejects palette index out of range', () => {
  assert.throws(() => parseStructure(makeStructure([1, 1, 1], palette, () => 7)), /outside the palette/);
});

// Real fixtures from the user: test/fixtures/*.mcstructure, with optional <name>.expected.json
// ({ size, blockCount, positions: [{ x, y, z, name }] }) next to them.
const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
for (const f of fs.existsSync(fixtures) ? fs.readdirSync(fixtures).filter(f => f.endsWith('.mcstructure')) : []) {
  test(`fixture ${f} parses`, () => {
    const s = parseStructure(fs.readFileSync(path.join(fixtures, f)));
    const expFile = path.join(fixtures, f.replace(/\.mcstructure$/, '.expected.json'));
    if (!fs.existsSync(expFile)) return;
    const exp = JSON.parse(fs.readFileSync(expFile, 'utf8'));
    if (exp.size) assert.deepEqual(s.size, exp.size);
    if (exp.blockCount != null) assert.equal(countBlocks(s), exp.blockCount);
    for (const p of exp.positions ?? []) assert.equal(blockAt(s, p.x, p.y, p.z)?.name ?? null, p.name, `at ${p.x},${p.y},${p.z}`);
  });
}
