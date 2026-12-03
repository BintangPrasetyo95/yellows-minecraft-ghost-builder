import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileKind } from '../src/structure/fileKind.js';

test('file kinds by extension', () => {
  assert.equal(fileKind('house.mcstructure').kind, 'structure');
  assert.equal(fileKind('HOUSE.MCSTRUCTURE').kind, 'structure');
  assert.equal(fileKind('GhostBuilder.mcpack').kind, 'pack');
  assert.equal(fileKind('GhostBuilder (1).zip').kind, 'pack');
  assert.equal(fileKind('download').kind, 'structure', 'no extension: try parsing');
  for (const f of ['a.schem', 'a.litematic', 'a.nbt', 'a.schematic']) {
    const k = fileKind(f);
    assert.equal(k.kind, 'unsupported');
    assert.match(k.message, /Java Edition/);
  }
  assert.match(fileKind('world.mcworld').message, /Structure Block/);
});
