import { createRoot } from 'react-dom/client';
import { useRef, useState } from 'react';
import { ActionExecutionSheet } from './components/ActionExecutionSheet';
import type { AgendaSessionItem } from './lib/execution-engine';
import './index.css';

const fixtureItem = {
  kind: 'session', key: 'demo-session', dateStr: '2026-12-14',
  objective: { id: 'demo-objective' }, objectiveTitle: 'Volver a leer con constancia',
  challenge: { id: 'demo-challenge', title: 'Diciembre: diez minutos por día', area: 'bienestar' },
  frontLabel: 'Constancia',
  activity: { id: 'demo-action', title: 'Leer diez minutos', days_of_week: [1, 2, 4], description: 'Marcá el tiempo real y anotá una idea que te llevás.' },
  discipline: { metricKey: 'min', metricLabel: 'tiempo', quantityUnit: 'min' },
  status: 'scheduled', scheduledTime: '19:00', plannedQuantity: 10, actualQuantity: null,
  quantityUnit: 'min', notes: '', log: null, isMovedIn: false, originalScheduledDate: null,
  rescheduledToDate: null, sessionGroupId: null
} as unknown as AgendaSessionItem;
function TestScreen() {
  const [show, setShow] = useState(true);
  const [saved, setSaved] = useState<{ qty: number | null; notes: string } | null>(null);
  const attempts = useRef(0);
  return <main style={{padding:'1rem',color:'#fff'}}>
    <h1 style={{fontSize:'1.2rem'}}>Prueba privada de Conquo</h1>
    <p>Datos de prueba. Sin conexión a cuentas ni datos reales.</p>
    <p>Objetivo → desafío → acción de hoy</p>
    {saved && <p role="status">Sesión registrada: {saved.qty} min · {saved.notes}</p>}
    <button type="button" onClick={() => setShow(true)}>Volver al registro</button>
    {show && <ActionExecutionSheet
      item={saved ? {...fixtureItem, status:'completed',actualQuantity:saved.qty,notes:saved.notes} : fixtureItem}
      todayDateStr="2026-12-14"
      allChallenges={[]}
      allLogs={[]}
      onOpenObjective={() => {}}
      onOpenChallenge={() => {}}
      onSaveLog={async p => {
        attempts.current++;
        if (attempts.current === 1) throw Error('Falla simulada');
        setSaved({qty:p.actualQuantity, notes:p.notes});
      }}
      onReschedule={async () => {}}
      onSkipOrClear={async () => {}}
      onClose={() => setShow(false)}
    />}
  </main>;
}
const frame = new URLSearchParams(location.search).get('frame');
createRoot(document.getElementById('root')!).render(frame ? <TestScreen /> :
  <iframe title="Conquo, prueba a 390 px" src="/?frame=1" width={390} height={812}
    style={{border:0,maxWidth:'100vw',maxHeight:'100dvh'}} />
);
