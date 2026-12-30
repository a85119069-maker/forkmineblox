// Plays the Roblox server's role against a running `launcher.js --forge`.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';

const { url, token } = JSON.parse(
  await readFile('.local/launcher.json', 'utf8'),
);
async function call(path, body) {
  const response = await fetch(url + path, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ version: 1, ...body }),
  });
  const value = await response.json();
  assert.ok(response.ok, `${path}: ${response.status} ${value.error}`);
  return value;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const session = await call('/v1/sessions', { robloxId: '123' });
const names = new Set();
let quads = 0;
for (let i = 1; i <= 20 && !names.has('grass_block'); i++) {
  await sleep(1000);
  await call('/v1/exchange', {
    inputs: [
      {
        id: session.id,
        frame: { version: 1, seq: i, controls: 0, yaw: 0, pitch: 0 },
      },
    ],
  });
  const { worlds } = await call('/v1/terrain', {
    players: [{ id: session.id }],
  });
  for (const partition of worlds[0].partitions) {
    quads += partition.quads.length;
    for (const entry of partition.palette) names.add(entry.name);
  }
}
const report = { session: session.status, quads, blocks: [...names] };
await writeFile('.local/forge-gateway.json', JSON.stringify(report, null, 2));
console.log(report);
assert.ok(names.has('grass_block') && quads > 0, 'No terrain received');
