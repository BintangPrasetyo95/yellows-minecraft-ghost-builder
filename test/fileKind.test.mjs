import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileKind } from '../src/structure/fileKind.js';

test('file kinds by extension', () => {
  assert.equal(fileKind('house.mcstructure').kind, 'structure');
  assert.equal(fileKind('HOUSE.MCSTRUCTURE').kind, 'structure');
  assert.equal(fileKind('GhostBuilder.mcpack').kind, 'pack');
  assert.equal(fileKind('GhostBuilder (1).zip').kind, 'pack');
  assert.equal(fileKind('download').kind, 'structure', 'no extension: try parsing');
  for (const f of ['a.schem', 'a.litematic', 'a.nbt']) assert.equal(fileKind(f).kind, 'structure', f);
  assert.equal(fileKind('a.schematic').kind, 'unsupported');
  assert.match(fileKind('a.schematic').message, /before Minecraft 1\.13/);
  assert.match(fileKind('world.mcworld').message, /Structure Block/);
});
