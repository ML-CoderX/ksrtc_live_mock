export function etaRange(remainingMs, incident = null) {
  const incidentMinutes = Math.max(0, incident?.remainingMinutes ?? 0);
  const remaining = Math.max(0, remainingMs / 60000) + incidentMinutes;
  return {
    minMinutes: Math.max(
      0,
      Math.floor(remaining - Math.max(1, remaining * 0.08)),
    ),
    maxMinutes: Math.ceil(
      remaining + Math.max(2, remaining * 0.2) + (incident?.stopped ? 5 : 0),
    ),
  };
}
export function arrivalOffset(profile, distanceKm) {
  for (const chunk of profile.chunks) {
    if (distanceKm <= chunk.toKm) {
      const span = chunk.toKm - chunk.fromKm;
      return (
        chunk.startMs +
        (span > 0
          ? Math.max(0, Math.min(1, (distanceKm - chunk.fromKm) / span)) *
            (chunk.endMs - chunk.startMs)
          : 0)
      );
    }
  }
  return profile.tripMs;
}
export function stopEstimates(
  profile,
  stops,
  tripStartMs,
  nowMs,
  incident = null,
) {
  const clock = (ms) =>
    new Date(ms).toLocaleTimeString('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  return Object.fromEntries(
    stops.map((stop) => {
      const scheduled =
        tripStartMs + arrivalOffset(profile, stop.distance_from_start_km);
      const range = etaRange(scheduled - nowMs, incident);
      return [
        stop.id,
        {
          scheduled: clock(scheduled),
          estimatedStart: clock(nowMs + range.minMinutes * 60000),
          estimatedEnd: clock(nowMs + range.maxMinutes * 60000),
          etaRange: range,
        },
      ];
    }),
  );
}
