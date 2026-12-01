import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

let client;
let closePool;
let step = 'prepare .env';
try {
  const envFile = new URL('../.env', import.meta.url);
  try {
    await readFile(envFile);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const example = await readFile(
      new URL('../.env.example', import.meta.url),
      'utf8',
    );
    try {
      await writeFile(
        envFile,
        example.replace(
          /^GPS_API_KEY=.*$/m,
          'GPS_API_KEY=' + randomBytes(24).toString('hex'),
        ),
        { flag: 'wx', mode: 0o600 },
      );
      console.log('Created .env from .env.example with a local GPS API key.');
    } catch (writeError) {
      if (writeError.code !== 'EEXIST') throw writeError;
    }
  }

  step = 'load the database configuration';
  const pool = await import('../backend/src/db/pool.js');
  closePool = pool.closePool;
  step = 'connect to PostgreSQL';
  client = await pool.getPool().connect();
  console.log('PostgreSQL is reachable.');

  step = 'validate GPS_API_KEY';
  if ((process.env.GPS_API_KEY || '').length < 16) {
    throw new Error(
      'Set GPS_API_KEY in .env to a local key of at least 16 characters.',
    );
  }

  step = 'apply database migrations';
  const { migrate } = await import('../backend/src/db/migrate.js');
  await migrate(client);
  console.log('Database migrations are up to date.');

  step = 'seed the empty database';
  const { loadSeedData, seed } = await import('../backend/src/db/seed.js');
  const counts = await seed(
    client,
    await loadSeedData(),
    process.env.DEMO_DRIVER_PIN || '2468',
    { onlyIfEmpty: true },
  );
  console.log(
    counts
      ? 'Loaded the demo fleet and stops into the empty database.'
      : 'The database already contains data. Automatic seed skipped.',
  );
} catch (error) {
  const cause = error.code ? ' (' + error.code + ')' : '';
  console.error('Karavali could not ' + step + cause + '.');
  if (step === 'connect to PostgreSQL') {
    console.error(
      'Start PostgreSQL and check that DATABASE_URL in .env points to an existing database with the correct login. Then run npm run dev again.',
    );
    console.error(
      'If you use the workspace PostgreSQL cluster on port 55432, start it with npm run db:local.',
    );
  } else if (step === 'validate GPS_API_KEY') {
    console.error(error.message);
  } else {
    console.error(
      'Check the local configuration and database permissions, then retry npm run dev.',
    );
  }
  process.exitCode = 1;
} finally {
  client?.release();
  await closePool?.();
}
