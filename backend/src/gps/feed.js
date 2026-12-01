// Keep consuming the delivery cursor while disconnected so reconnecting cannot
// stamp buffered, obsolete positions with a fresh wall-clock receipt time.
export async function receiveBatch(ingestion, feed, batch, now = Date.now()) {
  ingestion.speed = batch.speedMultiplier;
  ingestion.seed = batch.seed;
  ingestion.simulatedAt = batch.simulatedAt;
  ingestion.vehicles = new Map(batch.vehicles.map((v) => [v.deviceId, v]));
  feed.stats = batch.stats;
  if (!feed.enabled) {
    ingestion.connected = false;
    ingestion.emit('tick', ingestion.snapshot());
    return;
  }
  await ingestion.ingest(batch.packets);
  feed.log = [...batch.packets.slice(-50).reverse(), ...feed.log].slice(0, 50);
  feed.receipts = feed.receipts
    .filter((ts) => now - ts < 60000)
    .concat(batch.packets.map(() => now));
  ingestion.connected = feed.enabled;
}
