import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import {
  addGenericBlocks,
  attachForge,
  fixDirectPalette,
  handleHandshake,
  string,
  varint,
  vanillaMismatches,
} from '../bridge/forge.js';
import { minecraftConfig } from '../bridge/config.js';

const require = createRequire(import.meta.url);
const login = (...parts) => {
  const body = Buffer.concat(parts);
  return Buffer.concat([string('fml:handshake'), varint(body.length), body]);
};
const state = () => ({ mods: [], registries: [], snapshots: new Map() });

test('Forge mod list is echoed without forge:split and with no hashes', () => {
  const reply = handleHandshake(
    state(),
    login(
      varint(1),
      varint(1),
      string('mymod'),
      varint(2),
      string('forge:split'),
      string('1.1'),
      string('mymod:main'),
      string('7'),
      varint(1),
      string('minecraft:block'),
      varint(0),
    ),
  );
  assert.deepEqual(
    reply,
    login(
      varint(2),
      varint(1),
      string('mymod'),
      varint(1),
      string('mymod:main'),
      string('7'),
      varint(0),
    ),
  );
});

test('registry snapshot is stored and acknowledged; mod data is not', () => {
  const s = state();
  const reply = handleHandshake(
    s,
    login(
      varint(3),
      string('minecraft:block'),
      Buffer.from([1]),
      varint(1),
      string('minecraft:stone'),
      varint(1),
      varint(0),
      varint(0),
      varint(0),
    ),
  );
  assert.deepEqual(reply, login(varint(99)));
  assert.equal(s.snapshots.get('minecraft:block').get('minecraft:stone'), 1);
  assert.equal(handleHandshake(s, login(varint(5), varint(0))), null);
  assert.deepEqual(
    vanillaMismatches(s.snapshots.get('minecraft:block'), [
      { name: 'stone', id: 2 },
    ]),
    ['stone'],
  );
});

test('unsupported mod channels and truncated data fail loudly', () => {
  assert.throws(
    () =>
      handleHandshake(
        state(),
        Buffer.concat([string('mymod:login'), varint(0)]),
      ),
    /Unsupported mod login channel/,
  );
  assert.throws(() => handleHandshake(state(), login(varint(1), varint(3))));
});

test('client replies to Forge and declines unrelated login queries', () => {
  const client = new EventEmitter();
  const written = [];
  client.write = (name, data) => written.push(data);
  attachForge(client);
  assert.equal(client.tagHost, '\0FML3\0');
  client.emit('login_plugin_request', {
    messageId: 4,
    channel: 'velocity:player_info',
    data: Buffer.alloc(0),
  });
  client.emit('login_plugin_request', {
    messageId: 5,
    channel: 'fml:loginwrapper',
    data: login(varint(4), string('a.toml'), varint(0)),
  });
  assert.deepEqual(written, [
    { messageId: 4 },
    { messageId: 5, data: login(varint(99)) },
  ]);
});

test('16-bit direct palettes decode correctly on 1.20.1', () => {
  fixDirectPalette();
  const {
    DirectPaletteContainer,
  } = require('prismarine-chunk/src/pc/common/PaletteContainer.js');
  const BitArray = require('prismarine-chunk/src/pc/common/BitArrayNoSpan.js');
  const { SmartBuffer } = require('smart-buffer');
  const varInt = require('prismarine-chunk/src/pc/common/varInt.js');
  const source = new BitArray({ bitsPerValue: 16, capacity: 4096 });
  for (let i = 0; i < 4096; i++) source.set(i, 40000);
  const wire = new SmartBuffer();
  varInt.write(wire, source.length());
  source.writeBuffer(wire);
  const target = new DirectPaletteContainer({ bitsPerValue: 15 });
  target.readBuffer(SmartBuffer.fromBuffer(wire.toBuffer()), 16);
  assert.equal(target.get(0), 40000);
  assert.equal(target.get(4095), 40000);
});

test('Forge config is opt-in and pinned to 1.20.1', () => {
  assert.equal(minecraftConfig({}).version, '1.21.4');
  assert.equal(minecraftConfig({ MC_FORGE: 'true' }).version, '1.20.1');
  assert.throws(() =>
    minecraftConfig({ MC_FORGE: 'true', MC_VERSION: '1.21.4' }),
  );
});

test('unknown Forge states become a solid generic block for Roblox', () => {
  const registry = require('prismarine-registry')('1.20.1');
  addGenericBlocks(registry);
  const Block = require('prismarine-block')(registry);
  const block = Block.fromStateId(30000, 0);
  assert.equal(block.name, 'modded_block');
  assert.deepEqual(block.shapes, [[0, 0, 0, 1, 1, 1]]);
  assert.equal(block.transparent, false);
  assert.doesNotThrow(() => block.getProperties());
});

test('TaCZ entity data mapping is acknowledged on its own channel', () => {
  const tacz = (bytes) =>
    Buffer.concat([
      string('tacz:handshake'),
      varint(bytes.length),
      Buffer.from(bytes),
    ]);
  assert.deepEqual(handleHandshake(state(), tacz([2, 0, 0, 0, 0])), tacz([1]));
  assert.throws(
    () => handleHandshake(state(), tacz([9])),
    /Unsupported mod login channel/,
  );
});
