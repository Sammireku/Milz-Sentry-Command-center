import 'dotenv/config';
import { EventStore } from './server/db';
import { SseBroker } from './server/sse';
import { WorkerRunner } from './server/workers/runner';
import { evaluateEventWatchlists } from './server/alerts';
import { scheduleDailyBriefJob } from './server/brief';
import { phase1Workers } from './server/workers/phase1';
import { phase2Workers } from './server/workers/phase2';
import { phase3Workers } from './server/workers/phase3';
import { phase4Workers } from './server/workers/phase4';
import { phase5Workers } from './server/workers/phase5';
import { phase6Workers } from './server/workers/phase6';
import { phase7Workers } from './server/workers/phase7';

function main() {
  const store = new EventStore();
  const sse = new SseBroker();
  const runner = new WorkerRunner(store, sse, {
    onNewHighSeverityEvent: (event) => evaluateEventWatchlists(store, event),
  });

  const allWorkers = [
    ...phase1Workers,
    ...phase2Workers,
    ...phase3Workers,
    ...phase4Workers,
    ...phase5Workers,
    ...phase6Workers,
    ...phase7Workers,
  ];

  for (const w of allWorkers) {
    runner.register(w);
  }
  store.pruneUnregisteredSources(allWorkers.map((w) => w.name));

  console.log(`[worker] Starting Milz Sentry v2 ingestion scheduler (${allWorkers.length} workers)`);
  runner.startAll(400);
  scheduleDailyBriefJob(store);
}

main();
