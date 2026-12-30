// Minecraft 1.20.1 Forge (47.x, FML3) client support for Mineflayer.
// Wire format follows MinecraftForge branch 1.20.1: HandshakeMessages.java,
// NetworkInitialization.java, LoginWrapper.java and ForgeRegistry.Snapshot.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const WRAPPER = 'fml:loginwrapper';
const HANDSHAKE = 'fml:handshake';
const MAX_ENTRIES = 1_000_000;

class Reader {
  constructor(buffer) {
    this.buffer = buffer;
    this.offset = 0;
  }
  byte() {
    if (this.offset >= this.buffer.length)
      throw new Error('Truncated Forge packet');
    return this.buffer[this.offset++];
  }
  varint() {
    let value = 0;
    for (let shift = 0; shift < 35; shift += 7) {
      const b = this.byte();
      value |= (b & 127) << shift;
      if (!(b & 128)) return value >>> 0;
    }
    throw new Error('Invalid VarInt');
  }
  bytes(length = this.varint()) {
    if (this.offset + length > this.buffer.length)
      throw new Error('Truncated Forge packet');
    return this.buffer.subarray(this.offset, (this.offset += length));
  }
  string() {
    return this.bytes().toString('utf8');
  }
  list(read) {
    const count = this.varint();
    if (count > MAX_ENTRIES) throw new Error('Forge list too large');
    return Array.from({ length: count }, read);
  }
}

export function varint(value) {
  const out = [];
  let n = value >>> 0;
  do {
    const b = n & 127;
    n >>>= 7;
    out.push(n ? b | 128 : b);
  } while (n);
  return Buffer.from(out);
}
export function string(value) {
  const bytes = Buffer.from(value, 'utf8');
  return Buffer.concat([varint(bytes.length), bytes]);
}
const list = (items, write) =>
  Buffer.concat([varint(items.length), ...items.map(write)]);
const wrap = (payload, channel = HANDSHAKE) =>
  Buffer.concat([string(channel), varint(payload.length), payload]);
// TaCZ 1.20.1 NetworkHandler: server message 2 (synced entity data keys) is
// answered with its empty Acknowledge, message 1. The keys only drive visuals.
const TACZ = 'tacz:handshake';
const ACK = () => wrap(varint(99));

// Returns the response payload, or null when Forge expects no response.
export function handleHandshake(state, data) {
  const outer = new Reader(data);
  const channel = outer.string();
  const inner = outer.bytes();
  if (channel === TACZ && inner[0] === 2) return wrap(Buffer.from([1]), TACZ);
  if (channel !== HANDSHAKE)
    throw new Error(`Unsupported mod login channel: ${channel}`);
  const packet = new Reader(inner);
  const id = packet.varint();
  if (id === 5) return null; // S2CModData is declared noResponse().
  if (id === 1) {
    const mods = packet.list(() => packet.string());
    const channels = packet.list(() => [packet.string(), packet.string()]);
    state.registries = packet.list(() => packet.string());
    state.mods = mods;
    // Not advertising forge:split makes the server send ordinary packets.
    const accepted = channels.filter(([name]) => name !== 'forge:split');
    return wrap(
      Buffer.concat([
        varint(2),
        list(mods, string),
        list(accepted, ([k, v]) => Buffer.concat([string(k), string(v)])),
        varint(0), // Forge's own client sends an empty registry hash map.
      ]),
    );
  }
  if (id === 3) {
    const name = packet.string();
    if (packet.byte()) {
      const ids = packet.list(() => [packet.string(), packet.varint()]);
      state.snapshots.set(name, new Map(ids));
    }
    return ACK();
  }
  if (id === 4) return ACK(); // Server config files are not used by the bridge.
  if (id === 6)
    throw new Error('Forge server rejected the mod channel versions');
  throw new Error(`Unknown Forge handshake message ${id}`);
}

// Vanilla registry IDs must be unchanged, or names and collisions would be wrong.
export function vanillaMismatches(snapshot, entries) {
  return entries
    .filter((e) => snapshot.get(`minecraft:${e.name}`) !== e.id)
    .map((e) => e.name);
}

// The server's direct palette is wider than vanilla when mods add many states.
// prismarine-chunk otherwise decodes with the vanilla width and corrupts terrain.
let paletteFixed = false;
export function fixDirectPalette() {
  if (paletteFixed) return;
  const {
    DirectPaletteContainer,
  } = require('prismarine-chunk/src/pc/common/PaletteContainer.js');
  const read = DirectPaletteContainer.prototype.readBuffer;
  DirectPaletteContainer.prototype.readBuffer = function (buffer, bits) {
    if (bits !== this.data.bitsPerValue)
      this.data = new this.data.constructor({
        bitsPerValue: bits,
        capacity: this.data.capacity,
      });
    return read.call(this, buffer, bits);
  };
  paletteFixed = true;
}

// Modded state IDs have no names in the handshake. Treat every unknown state as
// an opaque full cube so prediction does not walk through modded blocks.
export function addGenericBlocks(registry, limit = 1 << 18) {
  const states = registry.blocksByStateId;
  const first =
    1 + Math.max(...Object.values(registry.blocks).map((b) => b.maxStateId));
  if (states[first]) return;
  for (let id = first; id < limit; id++)
    states[id] = {
      id: -1,
      name: 'modded_block',
      displayName: 'Modded block',
      minStateId: id,
      maxStateId: id,
      shapes: [[0, 0, 0, 1, 1, 1]],
      boundingBox: 'block',
      transparent: false,
      diggable: true,
      hardness: 1,
      material: 'default',
      drops: [],
      states: [],
    };
}

export function attachForge(client, { log = () => {}, onFailure } = {}) {
  const state = { mods: [], registries: [], snapshots: new Map() };
  client.tagHost = '\0FML3\0';
  client.forge = state;
  client.removeAllListeners('login_plugin_request');
  client.on('login_plugin_request', ({ messageId, channel, data }) => {
    // Other login queries get the normal "not understood" answer.
    if (channel !== WRAPPER)
      return client.write('login_plugin_response', { messageId });
    try {
      const response = handleHandshake(state, data);
      if (response)
        client.write('login_plugin_response', { messageId, data: response });
    } catch (error) {
      log({ event: 'forge_handshake_error', message: error.message });
      onFailure?.(error);
      client.end(error.message);
    }
  });
  return state;
}

export function forgeBotFactory(createBot, { log } = {}) {
  fixDirectPalette();
  return (options) => {
    const bot = createBot(options);
    const state = attachForge(bot._client, {
      log,
      onFailure: (error) => bot.emit('error', error),
    });
    bot._client.once('success', () => {
      // Modded argument parsers make the command tree undecodable. It is only
      // used to sign chat commands, which offline sessions never do.
      bot._client.removeAllListeners('declare_commands');
      const registry = require('minecraft-data')(options.version);
      const blocks = state.snapshots.get('minecraft:block');
      const items = state.snapshots.get('minecraft:item');
      const wrong = [
        ...(blocks ? vanillaMismatches(blocks, registry.blocksArray) : []),
        ...(items ? vanillaMismatches(items, registry.itemsArray) : []),
      ];
      log?.({
        event: 'forge_handshake_complete',
        mods: state.mods,
        blocks: blocks?.size ?? null,
        items: items?.size ?? null,
        vanillaIdMismatches: wrong.length,
      });
      if (wrong.length)
        bot.emit(
          'error',
          new Error(`Vanilla registry IDs differ: ${wrong.slice(0, 5)}`),
        );
    });
    bot.once('inject_allowed', () => addGenericBlocks(bot.registry));
    return bot;
  };
}
