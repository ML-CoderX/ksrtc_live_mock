import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import concurrently from 'concurrently';
import { config } from '../backend/src/config.js';

const dashboardUrl = 'http://127.0.0.1:5173';

function checkPort(host, port) {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', (error) => {
      reject(
        new Error(
          error.code === 'EADDRINUSE'
            ? 'Port ' +
                port +
                ' is already in use. Close the existing server and run npm run dev again.'
            : 'Cannot listen on ' +
                host +
                ':' +
                port +
                ' (' +
                error.code +
                ').',
        ),
      );
    });
    server.listen({ host, port, exclusive: true }, () => server.close(resolve));
  });
}

async function waitForDashboard(signal) {
  while (!signal.aborted) {
    try {
      const requestSignal = AbortSignal.any([
        signal,
        AbortSignal.timeout(1200),
      ]);
      // Wait for the backend listener before making requests through Vite's proxy.
      const health = await fetch(config.apiOrigin + '/health', {
        signal: requestSignal,
      });
      await health.arrayBuffer();
      if (!health.ok) {
        await delay(250, undefined, { signal });
        continue;
      }
      const [page, feed, fleet] = await Promise.all(
        ['/', '/api/provider/status', '/api/fleet'].map((path) =>
          fetch(dashboardUrl + path, { signal: requestSignal }),
        ),
      );
      const [html, status, snapshot] = await Promise.all([
        page.text(),
        feed.json(),
        fleet.json(),
      ]);
      if (
        page.ok &&
        html.includes('id="root"') &&
        feed.ok &&
        status.connected &&
        fleet.ok &&
        snapshot.buses?.length === 22
      ) {
        console.log('Karavali is ready at ' + dashboardUrl);
        return;
      }
    } catch {
      // Vite, the backend and the first ingestion batch start asynchronously.
    }
    await delay(250, undefined, { signal });
  }
}

try {
  await Promise.all([
    checkPort(config.host, config.port),
    checkPort('127.0.0.1', 5173),
  ]);
  const { commands, result } = concurrently(
    [
      { command: 'npm run dev -w backend', name: 'API', prefixColor: 'blue' },
      { command: 'npm run dev -w frontend', name: 'WEB', prefixColor: 'green' },
    ],
    { killOthersOn: ['success', 'failure'], killTimeout: 5000 },
  );
  const stopped = new AbortController();
  const finished = result.then(
    () => stopped.abort(),
    () => {
      stopped.abort();
      process.exitCode = 1;
    },
  );
  const deadline = AbortSignal.timeout(25000);
  try {
    await waitForDashboard(AbortSignal.any([stopped.signal, deadline]));
  } catch {
    if (!stopped.signal.aborted) {
      console.error(
        'Karavali did not receive the full demo fleet. Check the API and WEB messages above.',
      );
      process.exitCode = 1;
      for (const command of commands) command.kill();
    }
  }
  await finished;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
