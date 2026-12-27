import { setTimeout as delay } from 'node:timers/promises';
import { WebSocket } from 'ws';

function parseArgs() {
  const args = new Map();
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith('--') && arg.includes('=')) {
      const [k, v] = arg.slice(2).split('=');
      args.set(k.toLowerCase(), v);
    }
  }
  return {
    wsUrl: (args.get('ws-url') || process.env.WS_URL || 'ws://localhost:8080/ws').replace(/\/$/, ''),
    apiUrl: (args.get('api-url') || process.env.API_URL || 'http://localhost:8080').replace(/\/$/, ''),
    matchId: args.get('match-id') || process.env.MATCH_ID || 'demo',
    clients: Math.max(10, Number(args.get('clients') || process.env.CLIENTS || 50)),
  };
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[idx];
}

function formatTable(rows) {
  const col1Width = Math.max(...rows.map(([k]) => k.length), 24);
  const col2Width = Math.max(...rows.map(([, v]) => String(v).length), 14);
  const border = `+${'-'.repeat(col1Width + 2)}+${'-'.repeat(col2Width + 2)}+`;
  const lines = [border];
  for (const [k, v] of rows) {
    lines.push(`| ${k.padEnd(col1Width)} | ${String(v).padStart(col2Width)} |`);
  }
  lines.push(border);
  return lines.join('\n');
}

async function checkHealth(apiUrl) {
  try {
    const res = await fetch(`${apiUrl}/api/health`);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = await res.json();
    if (data?.status !== 'ok') {
      throw new Error(`Unexpected payload: ${JSON.stringify(data)}`);
    }
  } catch (err) {
    console.error(`Health check failed at ${apiUrl}/api/health: ${err instanceof Error ? err.message : String(err)}`);
    console.error('Make sure the Krikbuzz Live server is running (e.g. `cd server && npm run dev`).');
    process.exit(1);
  }
}

function openClient(wsUrl, matchId, since, onBall) {
  return new Promise((resolve, reject) => {
    const url = `${wsUrl}?matchId=${encodeURIComponent(matchId)}&since=${since}`;
    const ws = new WebSocket(url);
    const timer = setTimeout(() => {
      ws.terminate();
      reject(new Error(`Timed out connecting to ${url}`));
    }, 10000);

    ws.on('open', () => {
      clearTimeout(timer);
      resolve(ws);
    });
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg && msg.type === 'ball' && typeof msg.seq === 'number') {
          onBall(msg.seq, performance.now());
        }
      } catch {
        // ignore non-JSON
      }
    });
  });
}

async function main() {
  const cfg = parseArgs();
  await checkHealth(cfg.apiUrl);

  const clientCount = cfg.clients;
  const sockets = new Array(clientCount).fill(null);
  const clientMaxSeq = new Array(clientCount).fill(0);
  const clientSeqCounts = Array.from({ length: clientCount }, () => new Map());

  let phase = 'replay';
  let baselineSeq = 0;
  const targetLiveBalls = 3;
  const liveArrivals = new Map(); // seq -> Map<clientIdx, timestamp>
  let duplicates = 0;
  let replayGaps = 0;

  const handleBall = (clientIdx, seq, ts) => {
    const counts = clientSeqCounts[clientIdx];
    const prevCount = counts.get(seq) ?? 0;
    counts.set(seq, prevCount + 1);
    if (prevCount >= 1) {
      duplicates += 1;
    }

    if (seq > clientMaxSeq[clientIdx]) {
      clientMaxSeq[clientIdx] = seq;
    }

    if (phase === 'live' && seq > baselineSeq) {
      let map = liveArrivals.get(seq);
      if (!map) {
        map = new Map();
        liveArrivals.set(seq, map);
      }
      if (!map.has(clientIdx)) {
        map.set(clientIdx, ts);
      }
    }
  };

  try {
    // Phase A: Open concurrent connections
    await Promise.all(
      Array.from({ length: clientCount }, async (_, idx) => {
        sockets[idx] = await openClient(cfg.wsUrl, cfg.matchId, 0, (seq, ts) =>
          handleBall(idx, seq, ts)
        );
      })
    );

    // Allow initial replay flush to settle before establishing baseline
    await delay(350);
    baselineSeq = Math.max(0, ...clientMaxSeq);
    phase = 'live';

    // Wait for 3 live balls across all clients (max 25s)
    const phaseADeadline = Date.now() + 25000;
    let observedLiveSeqs = [];
    while (Date.now() < phaseADeadline) {
      const completed = Array.from(liveArrivals.entries())
        .filter(([, map]) => map.size === clientCount)
        .map(([seq]) => seq)
        .sort((a, b) => a - b);

      if (completed.length >= targetLiveBalls) {
        observedLiveSeqs = completed.slice(0, targetLiveBalls);
        break;
      }
      await delay(50);
    }

    if (observedLiveSeqs.length < targetLiveBalls) {
      throw new Error(
        `Phase A timeout: observed ${observedLiveSeqs.length}/${targetLiveBalls} live balls across all ${clientCount} clients.`
      );
    }

    const spreads = observedLiveSeqs.map((seq) => {
      const timestamps = Array.from(liveArrivals.get(seq).values());
      return Math.max(...timestamps) - Math.min(...timestamps);
    });
    const sortedSpreads = [...spreads].sort((a, b) => a - b);
    const p50 = percentile(sortedSpreads, 0.5);
    const p95 = percentile(sortedSpreads, 0.95);
    const maxSpread = sortedSpreads[sortedSpreads.length - 1] ?? 0;

    // Phase B: Disconnect 10 random clients, wait for 2 new live balls, then reconnect and verify replay
    const indices = Array.from({ length: clientCount }, (_, i) => i);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    const reconnectIndices = indices.slice(0, Math.min(10, clientCount));
    const stayIndices = indices.slice(reconnectIndices.length);

    const lastSeqByClient = new Map();
    for (const idx of reconnectIndices) {
      lastSeqByClient.set(idx, clientMaxSeq[idx]);
      sockets[idx]?.close();
      sockets[idx] = null;
    }

    const maxDisconnectedSeq = Math.max(...lastSeqByClient.values());
    const requiredTargetSeq = maxDisconnectedSeq + 2;

    const phaseBDeadline = Date.now() + 20000;
    while (Date.now() < phaseBDeadline) {
      const minStaySeq = Math.min(...stayIndices.map((idx) => clientMaxSeq[idx]));
      if (minStaySeq >= requiredTargetSeq) {
        break;
      }
      await delay(100);
    }

    const targetSeq = Math.min(...stayIndices.map((idx) => clientMaxSeq[idx]));
    if (targetSeq < requiredTargetSeq) {
      throw new Error(`Phase B timeout: remaining clients reached seq ${targetSeq}, expected >= ${requiredTargetSeq}.`);
    }

    // Reconnect the 10 clients with since=lastSeq and verify strict ascending replay
    const replayReceived = new Map();
    await Promise.all(
      reconnectIndices.map(async (idx) => {
        const since = lastSeqByClient.get(idx);
        const seqList = [];
        replayReceived.set(idx, seqList);
        sockets[idx] = await openClient(cfg.wsUrl, cfg.matchId, since, (seq, ts) => {
          seqList.push(seq);
          handleBall(idx, seq, ts);
        });
      })
    );

    // Wait briefly for replay delivery
    await delay(800);

    for (const idx of reconnectIndices) {
      const since = lastSeqByClient.get(idx);
      const list = replayReceived.get(idx) ?? [];

      // Check strict ascending order
      for (let i = 1; i < list.length; i++) {
        if (list[i] <= list[i - 1]) {
          replayGaps += 1;
        }
      }

      // Check every missed ball from since + 1 through targetSeq arrived
      const seqSet = new Set(list);
      for (let expected = since + 1; expected <= targetSeq; expected++) {
        if (!seqSet.has(expected)) {
          replayGaps += 1;
        }
      }
    }

    const passed = p95 < 1000 && replayGaps === 0 && duplicates === 0;

    console.log(
      formatTable([
        ['Metric', 'Value'],
        ['Clients', clientCount],
        ['Live Balls Observed', observedLiveSeqs.length],
        ['p50 Fan-out (ms)', p50.toFixed(2)],
        ['p95 Fan-out (ms)', p95.toFixed(2)],
        ['Max Fan-out (ms)', maxSpread.toFixed(2)],
        ['Reconnect Replay Gaps', replayGaps],
        ['Duplicates', duplicates],
        ['Overall', passed ? 'PASS' : 'FAIL'],
      ])
    );

    process.exitCode = passed ? 0 : 1;
  } finally {
    for (const ws of sockets) {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
    }
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});

