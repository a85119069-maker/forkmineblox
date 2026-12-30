import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mc from 'minecraft-protocol';
import mineflayer from 'mineflayer';
import { forgeBotFactory, string, varint } from '../../bridge/forge.js';

// Real TCP and serialization; the server side is a fixture, NOT a Forge server.
test('Mineflayer completes an FML3-style login over TCP', async () => {
  const server = mc.createServer({
    'online-mode': false,
    host: '127.0.0.1',
    port: 0,
    version: '1.20.1',
  });
  await once(server, 'listening');
  const replies = [];
  let serverHost;
  server.on('connection', (client) => {
    client.on('set_protocol', (p) => (serverHost = p.serverHost));
    // Hold the fixture's own login handler until the Forge exchange finishes.
    const login = client.listeners('login_start');
    client.removeAllListeners('login_start');
    client.once('login_start', (packet) => {
      const body = Buffer.concat([
        varint(1),
        varint(0),
        varint(0),
        varint(0),
        varint(0),
      ]);
      client.once('login_plugin_response', (reply) => {
        replies.push(reply);
        for (const handler of login) handler.call(client, packet);
      });
      client.write('login_plugin_request', {
        messageId: 0,
        channel: 'fml:loginwrapper',
        data: Buffer.concat([
          string('fml:handshake'),
          varint(body.length),
          body,
        ]),
      });
    });
  });
  const records = [];
  const bot = forgeBotFactory(mineflayer.createBot, {
    log: (r) => records.push(r),
  })({
    host: '127.0.0.1',
    port: server.socketServer.address().port,
    version: '1.20.1',
    username: 'ForgeFixture',
    auth: 'offline',
  });
  try {
    await once(bot._client, 'success', { signal: AbortSignal.timeout(10000) });
    assert.equal(serverHost.endsWith('\0FML3\0'), true);
    assert.equal(replies.length, 1);
    assert.equal(replies[0].messageId, 0);
    assert.ok(replies[0].data.length > 0);
    assert.equal(bot._client.listenerCount('declare_commands'), 0);
    assert.equal(records[0].event, 'forge_handshake_complete');
    assert.equal(bot.registry.blocksByStateId[30000].name, 'modded_block');
  } finally {
    bot.end();
    server.close();
  }
});
