import { useEffect, useState } from 'react';
import { requestEvaluationAdmission } from './hosted-admission.js';
import { EvaluationWorkspace } from './EvaluationWorkspace';

type Admission = 'checking' | 'admitted' | 'denied';

/** Admission controls entry to this UI, not the integrity of client-side simulations. */
export function HostedEvaluationGate() {
  const [admission, setAdmission] = useState<Admission>('checking');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void requestEvaluationAdmission(async (name: string, payload: Record<string, unknown>) => { const { invoke } = await import('@forge/bridge'); return invoke(name, payload); }).then(allowed => {
      if (active) setAdmission(allowed ? 'admitted' : 'denied');
    });
    return () => { active = false; };
  }, [attempt]);

  if (admission === 'admitted') return <EvaluationWorkspace hosted/>;
  if (admission === 'checking') return <main className="sp-auth-loading" role="status">
    <h1>ScopeProof evaluation</h1><p>Checking Jira permissions...</p>
  </main>;
  return <main className="sp-auth-loading" role="alert">
    <h1>Evaluation unavailable</h1>
    <p>This panel is not admitted to the synthetic evaluation. No evaluation session was started.</p>
    <button type="button" onClick={() => { setAdmission('checking'); setAttempt(n => n + 1); }}>Check access again</button>
  </main>;
}
