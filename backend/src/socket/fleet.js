export function attachFleetSockets(io, simulation) {
  const room = `route:${simulation.route.id}`;
  io.on('connection', (socket) => {
    socket.join(room);
    socket.emit('route:snapshot', simulation.snapshot());
    socket.on('route:subscribe', (payload, acknowledge) => {
      if (payload?.routeId !== simulation.route.id) {
        if (typeof acknowledge === 'function')
          acknowledge({
            error: { code: 'ROUTE_NOT_FOUND', message: 'Unknown route.' },
          });
        return;
      }
      socket.emit('route:snapshot', simulation.snapshot());
      if (typeof acknowledge === 'function')
        acknowledge({ ok: true, routeId: simulation.route.id });
    });
  });
  let lastCount = -1;
  const onTick = (snapshot) => {
    if (snapshot.buses.length !== lastCount) {
      io.to(room).emit('route:snapshot', snapshot);
      lastCount = snapshot.buses.length;
    }
    for (const bus of snapshot.buses)
      io.to(room).emit('bus:update', {
        ...bus,
        routeId: snapshot.routeId,
        etaRange: bus.etaRange,
      });
    io.to(room).emit('fleet:summary', {
      ...snapshot.summary,
      simulatedAt: snapshot.simulatedAt,
      speedMultiplier: snapshot.speedMultiplier,
      updatedAt: snapshot.updatedAt,
    });
  };
  const onState = (transition) => io.to(room).emit('bus:state', transition);
  const started = (value) => io.to(room).emit('incident:started', value);
  const cleared = (value) => io.to(room).emit('incident:cleared', value);
  simulation.on('incident:started', started);
  simulation.on('incident:cleared', cleared);
  simulation.on('tick', onTick);
  simulation.on('bus:state', onState);
  return () => {
    simulation.off('incident:started', started);
    simulation.off('incident:cleared', cleared);
    simulation.off('tick', onTick);
    simulation.off('bus:state', onState);
  };
}
