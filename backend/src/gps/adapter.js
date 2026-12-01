import { PROVIDER } from './identity.js';
/** Contract: vehicles() -> vehicle metadata; poll(cursor) -> packets, nextSeq, simulatedAt.
 * Adapters handle authentication/transport only. Ingestion owns validation and ordering. */
export class GpsAdapter {
  async vehicles() {
    throw new Error('Implement vehicles().');
  }
  async poll(_cursor) {
    throw new Error('Implement poll(cursor).');
  }
}
export class MockGpsAdapter extends GpsAdapter {
  constructor({ baseUrl, key, fetchImpl = fetch }) {
    super();
    this.baseUrl = baseUrl;
    this.key = key;
    this.fetch = fetchImpl;
    this.name = 'MockGpsAdapter';
    this.mode = 'polling';
  }
  async request(path, body) {
    const response = await this.fetch(this.baseUrl + path, {
      method: body === undefined ? 'GET' : 'POST',
      body: JSON.stringify(body),
      headers: { 'X-API-Key': this.key, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok)
      throw new Error(
        (await response.json()).error || `GPS provider HTTP ${response.status}`,
      );
    const data = await response.json();
    if (data.provider !== PROVIDER)
      throw new Error('Unexpected provider identity.');
    return data;
  }
  vehicles() {
    return this.request('/vehicles');
  }
  poll(cursor = 0) {
    return this.request('/positions?since=' + cursor);
  }
}
export class KsrtcVtmsAdapter extends GpsAdapter {
  // TODO: implement only after an authorized feed contract is supplied. Map vendor
  // IDs, UTC timestamps, units, event codes, authentication and pagination here.
  constructor() {
    super();
    this.name = 'KsrtcVtmsAdapter';
    throw new Error('Real VTMS feed is not configured. GPS remains simulated.');
  }
}
