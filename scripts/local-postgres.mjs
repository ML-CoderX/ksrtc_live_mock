import {
  access,
  mkdir,
  readFile,
  writeFile,
  unlink,
  readdir,
} from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { execFile as execFileCallback } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pg from 'pg';

const execFile = promisify(execFileCallback);
const root = fileURLToPath(new URL('../', import.meta.url));
const state = path.join(root, '.local');
const cluster = path.join(state, 'postgres');
const action = process.argv[2] || 'start';
if (!['start', 'stop'].includes(action)) throw new Error('Use start or stop.');
let binaryDirectory = process.env.POSTGRES_BIN;
if (!binaryDirectory && process.platform === 'win32') {
  const installed = 'C:\\Program Files\\PostgreSQL';
  const versions = (await readdir(installed))
    .filter((name) => /^\d+$/.test(name))
    .sort((a, b) => Number(b) - Number(a));
  if (versions.length)
    binaryDirectory = path.join(installed, versions[0], 'bin');
}
const binary = (name) =>
  binaryDirectory
    ? path.join(
        binaryDirectory,
        name + (process.platform === 'win32' ? '.exe' : ''),
      )
    : name;
const run = (name, args) =>
  execFile(binary(name), args, {
    windowsHide: true,
    timeout: 60000,
    maxBuffer: 1024 * 1024,
  });
const exists = async (name) => {
  try {
    await access(name);
    return true;
  } catch {
    return false;
  }
};
await mkdir(state, { recursive: true });
if (action === 'stop') {
  if (await exists(path.join(cluster, 'PG_VERSION'))) {
    try {
      await run('pg_ctl', ['-D', cluster, 'status']);
    } catch {
      console.log('Local demo PostgreSQL is already stopped.');
      process.exit(0);
    }
    await run('pg_ctl', ['-D', cluster, '-w', '-m', 'fast', 'stop']);
  }
  console.log(
    'Stopped only the workspace demo PostgreSQL cluster. The installed service was not changed.',
  );
} else {
  let credentials;
  const credentialsFile = path.join(state, 'local-db.json');
  if (await exists(credentialsFile))
    credentials = JSON.parse(await readFile(credentialsFile, 'utf8'));
  else {
    credentials = {
      user: 'karavali_demo',
      password: randomBytes(24).toString('hex'),
      host: '127.0.0.1',
      port: 55432,
    };
    await writeFile(credentialsFile, JSON.stringify(credentials) + '\n', {
      mode: 0o600,
    });
  }
  if (!(await exists(path.join(cluster, 'PG_VERSION')))) {
    const passwordFile = path.join(state, 'init-password.tmp');
    await writeFile(passwordFile, credentials.password + '\n', { mode: 0o600 });
    try {
      await run('initdb', [
        '-D',
        cluster,
        '-U',
        credentials.user,
        '--pwfile',
        passwordFile,
        '--auth-host=scram-sha-256',
        '--auth-local=scram-sha-256',
        '--encoding=UTF8',
        '--locale=C',
      ]);
    } finally {
      await unlink(passwordFile);
    }
  }
  let running = true;
  try {
    await run('pg_ctl', ['-D', cluster, 'status']);
  } catch {
    running = false;
  }
  if (!running)
    await run('pg_ctl', [
      '-D',
      cluster,
      '-l',
      path.join(state, 'postgres.log'),
      '-o',
      `-h 127.0.0.1 -p ${credentials.port}`,
      '-w',
      'start',
    ]);
  const client = new pg.Client({
    ...credentials,
    database: 'postgres',
    connectionTimeoutMillis: 5000,
  });
  await client.connect();
  try {
    const result = await client.query(
      'SELECT 1 FROM pg_database WHERE datname=$1',
      ['bus_tracker'],
    );
    if (!result.rows.length) await client.query('CREATE DATABASE bus_tracker');
  } finally {
    await client.end();
  }
  const connection = `postgresql://${credentials.user}:${credentials.password}@${credentials.host}:${credentials.port}/bus_tracker`;
  const connectionFile = path.join(state, 'connection.env');
  await writeFile(connectionFile, `DATABASE_URL=${connection}\n`, {
    mode: 0o600,
  });
  const envFile = path.join(root, '.env');
  if (!(await exists(envFile))) {
    const example = await readFile(path.join(root, '.env.example'), 'utf8');
    await writeFile(
      envFile,
      example.replace(/^DATABASE_URL=.*$/m, `DATABASE_URL=${connection}`),
      { mode: 0o600 },
    );
    console.log('Created ignored root .env for the workspace demo database.');
  } else {
    console.log(
      'Existing .env preserved. The workspace database connection is in ignored .local/connection.env.',
    );
  }
  console.log(
    'Workspace PostgreSQL ready at 127.0.0.1:55432, database bus_tracker. Existing PostgreSQL services were not changed.',
  );
}
