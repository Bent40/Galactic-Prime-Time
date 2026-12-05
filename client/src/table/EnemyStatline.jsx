import { statline } from './statline.js';

/**
 * The selected enemy token's statline, read from the enemy library (so editing the enemy
 * updates it). GM only — the player page never mounts it. Every line carries its reason:
 * §21.3 makes `why` required, §10.1 makes a ward name its cause and its removal.
 */
export default function EnemyStatline({ enemy }) {
  const s = statline(enemy);
  if (!s) return <div className="hint">This token is not linked to an enemy in the library.</div>;
  const where = (w) => (w ? <span className="sl-where">{w}</span> : null);
  return (
    <details className="statline" open>
      <summary><span>Statline</span><small>{s.tier} · {s.size} · budget {s.budget}</small></summary>
      {s.signature && <div className="sl-row"><span className="sl-k">Signature</span><span className="sl-v">
        <b className="sl-chip">{s.signature.text}</b>{s.signature.exception && <small> {s.signature.exception}</small>}
        {s.signature.note && <span className="sl-why">{s.signature.note}</span>}</span></div>}
      {s.weak.map((w, i) => <div key={'w' + i} className="sl-row"><span className="sl-k">{i ? '' : 'Weak'}</span><span className="sl-v"><b className="sl-chip weak">{w.type} ×2</b>{where(w.where)}<span className="sl-why">{w.why}</span></span></div>)}
      {s.heals.map((w, i) => <div key={'h' + i} className="sl-row"><span className="sl-k">{i ? '' : 'Heals'}</span><span className="sl-v"><b className="sl-chip heal">{w.type} heals</b>{where(w.where)}<span className="sl-why">{w.why}</span></span></div>)}
      {s.resists.map((r, i) => <div key={'r' + i} className="sl-row"><span className="sl-k">{i ? '' : 'Resists'}</span><span className="sl-v"><b className="sl-chip">{r.type} {r.value}</b>{where(r.where)}<span className="sl-why">{r.why}</span></span></div>)}
      {s.wards.map((u, i) => <div key={'u' + i} className="sl-row"><span className="sl-k">{i ? '' : 'Ward'}</span><span className="sl-v"><b className="sl-chip ward">Universal {u.value}</b>{where(u.where)} <small>needs {u.value + 1} Force in one hit</small>
        <span className="sl-why"><b>Cause:</b> {u.cause}</span><span className="sl-why"><b>Removal:</b> {u.removal}</span></span></div>)}
      {s.blank && <div className="sl-row"><span className="sl-k">Defences</span><span className="sl-v sl-why">None, by design.</span></div>}
      {s.phases.length > 0 && <div className="sl-row"><span className="sl-k">Phases</span><span className="sl-v">{s.phases.map((p, i) => <span key={i} className="sl-why"><b>{p.name}</b>{p.threshold ? ` · ${p.threshold}` : ''}{p.description ? ` — ${p.description}` : ''}</span>)}</span></div>}
      {s.notes && <details className="sl-notes"><summary>GM notes</summary><div className="sl-why" style={{ whiteSpace: 'pre-wrap' }}>{s.notes}</div></details>}
    </details>
  );
}
