// Reproducible check against a running, loopback, offline-mode Forge 1.20.1 server.
import mineflayer from 'mineflayer';
import { writeFile, mkdir } from 'node:fs/promises';
import { forgeBotFactory } from '../../bridge/forge.js';
import { minecraftConfig } from '../../bridge/config.js';

const { host, port, version } = minecraftConfig({
  ...process.env,
  MC_FORGE: 'true',
});
const report = { at: new Date().toISOString(), version, checks: {}, log: [] };
const bot = forgeBotFactory(mineflayer.createBot, {
  log: (record) => report.log.push(record),
})({ host, port, version, username: 'MBForgeTest', auth: 'offline' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function finish(error) {
  if (error) report.error = error.message;
  report.passed = !error && Object.values(report.checks).every(Boolean);
  await mkdir('.local', { recursive: true });
  await writeFile('.local/forge-smoke.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.passed ? 0 : 1);
}
const timer = setTimeout(() => finish(new Error('Timeout 120 s')), 120000);
bot.on('error', finish);
bot.on('kicked', (reason) =>
  finish(new Error(`Kicked: ${JSON.stringify(reason)}`)),
);
bot.on('end', (reason) => finish(new Error(`Disconnected: ${reason}`)));
bot.once('spawn', async () => {
  try {
    report.checks.spawn = true;
    await bot.waitForChunksToLoad();
    report.checks.handshake = report.log.some(
      (r) => r.event === 'forge_handshake_complete',
    );
    const below = bot.blockAt(bot.entity.position.offset(0, -1, 0));
    report.blockBelow = below?.name ?? null;
    report.checks.terrain = Boolean(below?.name);
    const start = bot.entity.position.clone();
    bot.setControlState('forward', true);
    await sleep(1500);
    bot.clearControlStates();
    report.distance = bot.entity.position.distanceTo(start);
    report.checks.movement = report.distance > 0.5;
    await sleep(30000); // Catch late kicks and keepalive failures.
    report.checks.stayedConnected = true;
    clearTimeout(timer);
    await finish();
  } catch (error) {
    await finish(error);
  }
});
