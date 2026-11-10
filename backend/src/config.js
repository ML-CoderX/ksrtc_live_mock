import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

dotenv.config({
  path: fileURLToPath(new URL('../../.env', import.meta.url)),
  quiet: true,
});

const port = Number(process.env.PORT || 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

const host = process.env.HOST || '127.0.0.1';
const clientHost =
  host === '0.0.0.0' ? '127.0.0.1' : host === '::' ? '::1' : host;
export const config = Object.freeze({
  port,
  host,
  apiOrigin: `http://${clientHost.includes(':') ? `[${clientHost}]` : clientHost}:${port}`,
  frontendOrigin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
});
