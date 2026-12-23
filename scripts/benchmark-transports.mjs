#!/usr/bin/env node
/**
 * Real multi-browser Playwright transport benchmark comparing:
 *  1) WebRTC P2P Browser-as-Server (Pure Public WebTorrent Trackers)
 *  2) WebRTC P2P Browser-as-Server (Same-Origin Worker Signaling Relay + RTCDataChannel mesh)
 *  3) Cloudflare Durable Object Edge WebSocket Room
 *  4) Hybrid Auto Fallback (Simulated P2P ICE failure -> Cloudflare Edge DO)
 *
 * Usage:
 *   node scripts/benchmark-transports.mjs --url https://katamari.jeffscott.world --clients 4
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
function getArg(name, fallback) {
  const idx = args.indexOf(name);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
}

const TARGET_URL = getArg('--url', 'http://127.0.0.1:4173');
const CLIENTS = Math.max(4, Number(getArg('--clients', '4')) || 4);
const OUT_JSON = getArg('--out-json', 'docs/transport-benchmark.json');

const systemChrome = ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find((p) =>
  fs.existsSync(p),
);

function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 10) / 10;
}

function randomCode(prefix) {
  return `${prefix}${Math.random().toString(36).slice(2, 6).toUpperCase()}`.slice(0, 8);
}

async function runScenario(browser, spec) {
  const roomCode = randomCode(spec.prefix);
  const contexts = [];
  const pages = [];
  const joinTimes = [];
  let joinedCount = 0;
  let meshConnectedCount = 0;
  let hostLeaveRecoveryMs = null;
  let fallbackObserved = false;
  const rttSamples = [];
  const errors = [];

  try {
    for (let i = 0; i < CLIENTS; i += 1) {
      const ctx = await browser.newContext({ viewport: { width: 960, height: 640 } });
      const page = await ctx.newPage();
      contexts.push(ctx);
      pages.push(page);
      await page.goto(TARGET_URL, { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await page.waitForFunction(() => Boolean(window.__KATAMARI__?.joinRoomDirect), undefined, {
        timeout: 20_000,
      });
    }

    // Join all clients sequentially/concurrently and time room entry
    const joinPromises = pages.map(async (page, idx) => {
      const t0 = performance.now();
      try {
        await page.evaluate(
          ({ code, nick, mode, sig, simFail }) =>
            window.__KATAMARI__.joinRoomDirect({
              roomCode: code,
              nickname: nick,
              levelId: 'story:sunbeam-study',
              transportMode: mode,
              p2pSignaling: sig,
              simulateP2pFailure: simFail,
            }),
          {
            code: roomCode,
            nick: `BenchP${idx + 1}`,
            mode: spec.transportMode,
            sig: spec.p2pSignaling,
            simFail: Boolean(spec.simulateP2pFailure),
          },
        );
        const dt = performance.now() - t0;
        joinTimes.push(dt);
        joinedCount += 1;
      } catch (err) {
        errors.push(`P${idx + 1}: ${err instanceof Error ? err.message : String(err)}`);
      }
    });
    await Promise.all(joinPromises);

    // Wait up to spec.meshTimeoutMs for all clients to see all peers
    const waitStart = performance.now();
    while (performance.now() - waitStart < (spec.meshTimeoutMs ?? 9000)) {
      const states = await Promise.all(
        pages.map((p) => p.evaluate(() => window.__KATAMARI__.getMultiplayerState())),
      );
      meshConnectedCount = states.filter((s) => s.connected && s.players.length >= CLIENTS).length;
      if (states.some((s) => Boolean(s.fallbackReason))) {
        fallbackObserved = true;
      }
      if (meshConnectedCount === CLIENTS) break;
      await new Promise((r) => setTimeout(r, 250));
    }

    // Collect live RTT samples from all connected peers over ~3.5s
    await new Promise((r) => setTimeout(r, 3500));
    const midStates = await Promise.all(
      pages.map((p) => p.evaluate(() => window.__KATAMARI__.getMultiplayerState())),
    );
    for (const st of midStates) {
      if (typeof st.rttMs === 'number' && st.rttMs > 0) rttSamples.push(st.rttMs);
      if (st.fallbackReason) fallbackObserved = true;
    }

    // Start match on current host if mesh formed
    const hostIdx = midStates.findIndex((s) => s.connected && s.isHost);
    if (hostIdx >= 0 && meshConnectedCount >= 2) {
      await pages[hostIdx].evaluate(() => window.__KATAMARI__.startRoomMatchDirect());
      await new Promise((r) => setTimeout(r, 1200));

      // Disconnect the host abruptly and measure time until another peer becomes host!
      const oldHostId = midStates[hostIdx].hostId;
      const leaveStart = performance.now();
      await pages[hostIdx].evaluate(() => window.__KATAMARI__.leaveRoomDirect());

      const remaining = pages.filter((_, idx) => idx !== hostIdx);
      const recoverDeadline = performance.now() + 8000;
      while (performance.now() < recoverDeadline) {
        const remStates = await Promise.all(
          remaining.map((p) => p.evaluate(() => window.__KATAMARI__.getMultiplayerState())),
        );
        const migrated = remStates.some((s) => s.connected && s.hostId && s.hostId !== oldHostId && s.isHost);
        if (migrated) {
          hostLeaveRecoveryMs = Math.round(performance.now() - leaveStart);
          break;
        }
        await new Promise((r) => setTimeout(r, 50));
      }
    }
  } finally {
    for (const ctx of contexts) {
      await ctx.close().catch(() => {});
    }
  }

  return {
    name: spec.name,
    transportMode: spec.transportMode,
    p2pSignaling: spec.p2pSignaling ?? 'n/a',
    clientsAttempted: CLIENTS,
    joinedCount,
    fullMeshClients: meshConnectedCount,
    joinSuccessPct: Math.round((meshConnectedCount / CLIENTS) * 100),
    joinP50Ms: percentile(joinTimes, 50),
    joinP95Ms: percentile(joinTimes, 95),
    rttP50Ms: percentile(rttSamples, 50),
    rttP95Ms: percentile(rttSamples, 95),
    hostLeaveRecoveryMs,
    fallbackObserved,
    errors,
  };
}

async function main() {
  console.log(`Benchmarking Katamari Web transports against ${TARGET_URL} with ${CLIENTS} real Chromium clients...`);
  const browser = await chromium.launch({
    headless: true,
    executablePath: systemChrome,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
    ],
  });

  const scenarios = [
    {
      name: 'Cloudflare Edge DO (WebSocket Hibernation)',
      prefix: 'EDG',
      transportMode: 'edge-do',
      meshTimeoutMs: 7000,
    },
    {
      name: 'WebRTC P2P Browser-as-Server (Worker Signaling)',
      prefix: 'P2W',
      transportMode: 'webrtc-p2p',
      p2pSignaling: 'worker',
      meshTimeoutMs: 10000,
    },
    {
      name: 'WebRTC P2P Browser-as-Server (Public WebTorrent Trackers)',
      prefix: 'P2T',
      transportMode: 'webrtc-p2p',
      p2pSignaling: 'tracker',
      meshTimeoutMs: 11000,
    },
    {
      name: 'Hybrid Auto Fallback (Simulated ICE Failure → Edge DO)',
      prefix: 'FLB',
      transportMode: 'webrtc-p2p',
      p2pSignaling: 'worker',
      simulateP2pFailure: true,
      meshTimeoutMs: 8000,
    },
  ];

  const results = [];
  for (const sc of scenarios) {
    console.log(` -> Running: ${sc.name}`);
    const r = await runScenario(browser, sc);
    console.log('    Result:', JSON.stringify(r));
    results.push(r);
  }

  await browser.close();

  const report = {
    measuredAt: new Date().toISOString(),
    targetUrl: TARGET_URL,
    clients: CLIENTS,
    results,
  };
  fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
  fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2));
  console.log(`Saved benchmark results to ${OUT_JSON}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
