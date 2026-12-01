import { useState } from 'react';
import { useI18n } from '../i18n.js';

export function Choice({ label, value, onChange, items }) {
  const { t } = useI18n();
  return (
    <label>
      {t(label)}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {items.map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Field({ label, type = 'number', ...props }) {
  const { t } = useI18n();
  return (
    <label>
      {t(label)}
      <input type={type} {...props} />
    </label>
  );
}
const types = {
  TRAFFIC: 35,
  ROAD_WORK: 40,
  PUNCTURE: 0,
  BREAKDOWN: 0,
  BLOCKAGE: 30,
  SHORT_STOP: 0,
  CUSTOM: 0,
};
export default function AdminControls({ state, bus, stops, command }) {
  const { t, stopName, incidentReason, language } = useI18n();
  const [scope, setScope] = useState('bus'),
    [type, setType] = useState('PUNCTURE'),
    [factor, setFactor] = useState('0'),
    [unit, setUnit] = useState('minutes');
  const [start, setStart] = useState(''),
    [a, setA] = useState(stops[0].id),
    [b, setB] = useState(stops[1].id);
  const stopItems = stops.map((s) => [s.id, stopName(s.name)]);
  function submit(fn) {
    return (e) => {
      e.preventDefault();
      fn(Object.fromEntries(new FormData(e.currentTarget)));
    };
  }
  return (
    <>
      <section>
        <h2>{t('simulationClock')}</h2>
        <div className="admin-actions">
          {[10, 20, 30, 60].map((n) => (
            <button
              key={n}
              aria-pressed={state.speed === n}
              onClick={() => command('speed', { value: n })}
            >
              {n}×
            </button>
          ))}
        </div>
        <form
          onSubmit={submit((v) => command('speed', { value: Number(v.speed) }))}
        >
          <Field
            label="customSpeed"
            name="speed"
            required
            min="1"
            max="120"
            step="any"
            defaultValue={state.speed}
          />
          <button>{t('apply')}</button>
        </form>
        <button onClick={() => command('pause', { value: !state.paused })}>
          {t(state.paused ? 'resume' : 'pause')}
        </button>
        <form onSubmit={submit((v) => command('restart', { seed: v.seed }))}>
          <Field
            label="seedLabel"
            type="text"
            name="seed"
            defaultValue={state.seed}
            required
            maxLength={128}
          />
          <button>{t('restartSimulation')}</button>
        </form>
        <h3>
          {t('busSpeed')} · {bus.number}
        </h3>
        <p>{t('tripMinutes', { minutes: bus.tripMinutes.toFixed(1) })}</p>
        <form
          onSubmit={submit((v) =>
            command('bus-speed', { busId: bus.busId, [unit]: Number(v.value) }),
          )}
        >
          <Choice
            label="overrideUnit"
            value={unit}
            onChange={setUnit}
            items={[
              ['minutes', t('tripTimeUnit')],
              ['kmh', t('cruise')],
            ]}
          />
          <Field label="value" name="value" required step="any" min="1" />
          <button>{t('apply')}</button>
        </form>
        <button
          onClick={() =>
            command('bus-speed', { busId: bus.busId, reset: true })
          }
        >
          {t('defaultSpeed')}
        </button>
      </section>
      <section>
        <h2>{t('delays')}</h2>
        <form
          onSubmit={submit((v) =>
            command('delay', {
              scope,
              type,
              busId: bus.busId,
              factor: Number(factor) / 100,
              minutes: Number(v.minutes),
              reason: v.reason,
              from: a,
              to: b,
              stopId: start,
            }),
          )}
        >
          <Choice
            label="scope"
            value={scope}
            onChange={setScope}
            items={['bus', 'all', 'segment', 'random'].map((k) => [
              k,
              t('scope' + k),
            ])}
          />
          {scope === 'segment' && (
            <>
              <Choice
                label="plannerfrom"
                value={a}
                onChange={setA}
                items={stopItems}
              />
              <Choice
                label="plannerto"
                value={b}
                onChange={setB}
                items={stopItems}
              />
            </>
          )}
          <Choice
            label="reason"
            value={type}
            onChange={(v) => {
              setType(v);
              setFactor(String(types[v]));
            }}
            items={Object.keys(types).map((k) => [k, t(k)])}
          />
          {type === 'CUSTOM' && (
            <Field
              type="text"
              label="customReason"
              name="reason"
              required
              maxLength={95}
            />
          )}
          <Field
            label="speedPercent"
            required
            min="0"
            max="99"
            value={factor}
            onChange={(e) => setFactor(e.target.value)}
          />
          <Field
            label="duration"
            required
            min="0.1"
            max="30"
            name="minutes"
            step="any"
            defaultValue="15"
          />
          <Choice
            label="startDelay"
            value={start}
            onChange={setStart}
            items={[['', t('now')], ...stopItems]}
          />
          <button>{t('createDelay')}</button>
        </form>
        <button
          aria-pressed={state.automatic}
          onClick={() => command('automatic', { value: !state.automatic })}
        >
          {t('autoDelays')} · {t(state.automatic ? 'on' : 'off')}
        </button>
        <h3>{t('delayList')}</h3>
        {state.delays.length === 0 && <p>{t('noDelays')}</p>}
        {state.delays.map((d) => (
          <div key={d.id}>
            {d.busId} · {t(d.state)} · {incidentReason(d.reason)}{' '}
            {d.since &&
              new Date(d.since).toLocaleTimeString(
                language === 'kn' ? 'kn-IN' : 'en-IN',
                {
                  timeZone: 'Asia/Kolkata',
                },
              )}{' '}
            <button onClick={() => command('clear', { id: d.id })}>
              {t('clear')}
            </button>
          </div>
        ))}
        <button
          disabled={!state.delays.length}
          onClick={() => command('clear', {})}
        >
          {t('clearAll')}
        </button>
      </section>
    </>
  );
}
