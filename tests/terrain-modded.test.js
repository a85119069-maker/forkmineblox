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

test('an unconfirmed batch is not resent until the delay expires', async () => {
  const bot = new EventEmitter();
  bot.entity = { position: new Vec3(4, 4, 4), velocity: new Vec3(0, 0, 0) };
  bot.blockAt = () => ({
    name: 'stone',
    stateId: 1,
    shapes: [[0, 0, 0, 1, 1, 1]],
    transparent: false,
  });
  const player = Object.assign(new EventEmitter(), {
    id: 'p',
    bot,
    worldEpoch: 1,
    status: 'ready',
  });
  let time = 0;
  const stats = [];
  const terrain = new TerrainService({
    resendMs: 8000,
    now: () => time,
    onStats: (s) => stats.push(s),
  });
  try {
    const first = await terrain.stream(player);
    assert.equal(first.partitions.length, 16);
    time = 500;
    assert.equal((await terrain.stream(player)).partitions.length, 0);
    time = 9000;
    const retry = await terrain.stream(player);
    assert.deepEqual(retry.partitions, first.partitions);
    assert.equal(stats.at(-1).resent, 16);
    const known = Object.fromEntries(
      retry.partitions.map((p) => [p.key, p.revision]),
    );
    const next = await terrain.stream(player, { epoch: retry.epoch, known });
    assert.ok(next.partitions.length > 0);
    assert.ok(next.partitions.every((p) => !known[p.key]));
  } finally {
    await terrain.close();
  }
});
