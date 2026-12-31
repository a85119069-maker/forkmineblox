import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { Vec3 } from 'vec3';
import { TerrainService } from '../bridge/terrain.js';

test('different modded states merge into one generic block', async () => {
  const bot = new EventEmitter();
  bot.entity = { position: new Vec3(4, 4, 4) };
  // A full partition alternating between two unknown state IDs.
  bot.blockAt = (p) => ({
    name: 'modded_block',
    stateId: 30000 + ((((p.x + p.y + p.z) % 2) + 2) % 2),
    shapes: [[0, 0, 0, 1, 1, 1]],
    transparent: false,
  });
  const player = Object.assign(new EventEmitter(), {
    id: 'p',
    bot,
    worldEpoch: 1,
  });
  const terrain = new TerrainService();
  try {
    const result = await terrain.partition(
      player,
      terrain.state(player),
      '0,0,0',
    );
    assert.equal(result.palette.length, 1);
    assert.equal(new Set(result.voxels).size, 1);
    assert.equal(result.quads.length, 0);
  } finally {
    await terrain.close();
  }
});
