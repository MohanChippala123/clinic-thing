import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import type { components } from './schema';
import './style.css';
import './studio.css';
const WalkableClinic = lazy(() => import('./WalkableClinic'));
import { clinicRooms, type RoomId } from './roomCatalog';

type Case = components['schemas']['PublicCase'];
type Brief = components['schemas']['Brief'];
type Encounter = components['schemas']['EncounterState'];
type Event = components['schemas']['Event'];
type Filter = 'All' | 'Conversation' | 'Tests & exams' | 'Plan';
const uid = () => crypto.randomUUID();
const eventText = (event: Event) => String(event.payload.text ?? event.payload.itemId ?? event.type.replaceAll('_', ' '));
const time = (date: string) => new Date(date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const dateTime = (date: string) => new Date(date).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response;
  try { response = await fetch('/api' + path, { method, headers: { 'Content-Type': 'application/json', 'X-Clinicforge': '1' }, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new Error('Cannot reach the local API. Check that the API is running, then retry.'); }
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || `Request failed (${response.status}). Please retry.`);
  }
  if (response.headers.get('content-type')?.includes('text/event-stream')) {
    const stream = await response.text();
    const data = stream.split('\n').find(line => line.startsWith('data: '));
    if (!data) throw new Error('No finalized patient turn was returned. Refresh the encounter to recover.');
    return JSON.parse(data.slice(6));
  }
  return response.json();
}
function Findings({ events, brief, onSource }: {events: Event[]; brief: Brief; onSource: (id: string) => void}) {
  if (!events.length) return <p>No results recorded yet.</p>;
  return <ul className="chart-evidence">{events.map(event => <li key={event.id}>
    <strong>{brief.actions.find(action => action.id === event.payload.itemId)?.label ?? 'Finding'}</strong>
    <button type="button" onClick={() => onSource(event.id)}>{eventText(event)}</button>
  </li>)}</ul>;
}

function App() {
  const [cases, setCases] = useState<Case[]>([]);
  const [brief, setBrief] = useState<Brief | null>(null);
  const [encounter, setEncounter] = useState<Encounter | null>(null);
  const [attempts, setAttempts] = useState<Encounter[]>([]);
  const [view, setView] = useState<'library' | 'history' | 'encounter' | 'account'>(() => window.location.hash === '#signup' ? 'account' : 'library');
  const [username, setUsername] = useState<string | null>(null);
  const [accountName, setAccountName] = useState('');
  const [password, setPassword] = useState('');
  const [registering, setRegistering] = useState(() => window.location.hash === '#signup');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [tab, setTab] = useState<'History' | 'Examination' | 'Tests' | 'Assessment'>('History');
  const [tool, setTool] = useState<'interview' | 'exam' | 'lab' | 'plan' | 'chart' | null>(null);
  const floor = useRef<HTMLDivElement>(null);
  const workspaceHeading = useRef<HTMLHeadingElement>(null);
  const timelineHeading = useRef<HTMLHeadingElement>(null);
  const [filter, setFilter] = useState<Filter>('All');
  const [diagnosis, setDiagnosis] = useState('');
  const [rationale, setRationale] = useState('');
  const [plans, setPlans] = useState<string[]>([]);
  const [highlight, setHighlight] = useState('');
  const [showReport, setShowReport] = useState(true);
  const [mobilePanel, setMobilePanel] = useState<'Patient' | 'Timeline' | 'Workspace'>('Timeline');
  const chatInput = useRef<HTMLTextAreaElement>(null);
  const mainHeading = useRef<HTMLHeadingElement>(null);
  async function history() { const result = await request<Encounter[]>('/encounters'); setAttempts(result); return result; }
  useEffect(() => { (async () => {
    try {
      const list = await request<Case[]>('/cases'); setCases(list);
      if (list[0]) setBrief(await request<Brief>(`/cases/${list[0].id}/brief`));
      setUsername((await request<{username: string | null}>('/auth/me')).username);
      await history();
    } catch (e) { setError((e as Error).message); } finally { setLoading(false); }
  })(); }, []);
  async function perform(action: () => Promise<void>) {
    setBusy(true); setError('');
    try { await action(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function changeAccount(action: 'register' | 'login' | 'logout') {
    await perform(async () => {
      const body = action === 'logout' ? undefined : { username: accountName, password };
      const result = await request<{ username: string | null }>(`/auth/${action}`, 'POST', body);
      setUsername(result.username);
      setEncounter(null);
      setAttempts([]);
      setMessage('');
      setDiagnosis('');
      setRationale('');
      setPlans([]);
      setPassword('');
      setAccountName('');
      setView('library');
      await history();
    });
  }
  function openState(state: Encounter) {
    setEncounter(state); setView('encounter'); setMessage(''); setDiagnosis(''); setRationale(''); setPlans([]);
    setTool(null); setTab('History'); setFilter('All'); setHighlight(''); setShowReport(true); setMobilePanel('Timeline');
    window.setTimeout(() => mainHeading.current?.focus(), 0);
  }
  function visitRoom(id: RoomId, focusTask = false) {
    const destination = clinicRooms.find(item => item.id === id)!;
    setTool(id === 'consult' ? 'interview' : id);
    setTab(destination.tab);
    setMobilePanel(id === 'consult' ? 'Timeline' : 'Workspace');
    if (focusTask) requestAnimationFrame(() => {
      if (id === 'consult') (chatInput.current ?? timelineHeading.current)?.focus();
      else workspaceHeading.current?.focus();
    });
  }
  async function start() {
    if (!brief) return;
    await perform(async () => {
      openState(await request<Encounter>('/encounters', 'POST', { caseId: brief.id, mode: 'practice' }));
      await history();
    });
  }
  async function reopen(id: string) {
    await perform(async () => {
      const state = await request<Encounter>(`/encounters/${id}`);
      setBrief(await request<Brief>(`/cases/${state.caseId}/brief`));
      openState(state);
    });
  }
  async function send(e: FormEvent) {
    e.preventDefault(); if (!message.trim() || !encounter) return;
    const text = message.trim();
    await perform(async () => {
      const state = await request<Encounter>(`/encounters/${encounter.id}/chat`, 'POST', { message: text, clientMessageId: uid() });
      setEncounter(state); setMessage('');
      window.setTimeout(() => { document.getElementById('latest-turn')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); chatInput.current?.focus(); }, 0);
    });
  }
  async function takeAction(action: Brief['actions'][number]) {
    if (!encounter) return;
    await perform(async () => setEncounter(await request<Encounter>(`/encounters/${encounter.id}/actions`, 'POST', {
      type: action.kind, actionId: action.id, idempotencyKey: uid(), expectedRevision: encounter.revision,
    })));
  }
  async function submit(e: FormEvent) {
    e.preventDefault(); if (!encounter) return;
    await perform(async () => {
      setEncounter(await request<Encounter>(`/encounters/${encounter.id}/submit`, 'POST', {
        diagnosisId: diagnosis, rationale: rationale.trim(), planIds: plans, idempotencyKey: uid(), expectedRevision: encounter.revision,
      }));
      setShowReport(true);
      requestAnimationFrame(() => mainHeading.current?.focus());
      await history();
    });
  }
  function jump(id: string) {
    if (encounter?.status !== 'completed') setTool('interview');
    setShowReport(false); setFilter('All'); setHighlight(id); setMobilePanel('Timeline');
    window.setTimeout(() => { const element = document.getElementById('event-' + id); const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; element?.scrollIntoView({ behavior: reduceMotion ? 'instant' : 'smooth', block: 'center' }); element?.focus({ preventScroll: true }); }, 50);
  }
  const complete = encounter?.status === 'completed';
  const report = encounter?.evaluation;
  const visibleEvents = (encounter?.events ?? []).filter(event => {
    if (event.id === highlight) return true;
    if (filter === 'Conversation') return event.type.includes('utterance') || event.type === 'encounter_started';
    if (filter === 'Tests & exams') return event.type.startsWith('test_') || event.type.startsWith('examination_');
    if (filter === 'Plan') return event.type === 'diagnosis_submitted' || event.type === 'plan_submitted';
    return event.type !== 'fact_disclosed';
  });
  const patientReplies = encounter?.events.filter(event => event.type === 'patient_utterance_final') ?? [];
  const findings = encounter?.events.filter(event => event.type === 'test_resulted' || event.type === 'examination_resulted') ?? [];
  const progress = {
    interview: patientReplies.length > 0,
    exam: findings.some(event => event.type === 'examination_resulted'),
    tests: findings.some(event => event.type === 'test_resulted'),
    plan: Boolean(diagnosis && rationale.trim() && plans.length),
  };
  function suggest(question: string) {
    setMessage(question);
    chatInput.current?.focus();
  }
  function panels() {
    if (!brief || !encounter) return null;
    return <><div className="mobile-switch" aria-label="Encounter panels">{(['Patient', 'Timeline', 'Workspace'] as const).map(panel => <button className={mobilePanel === panel ? 'active' : ''} key={panel} onClick={() => setMobilePanel(panel)}>{panel === 'Timeline' ? 'Conversation' : panel === 'Workspace' ? 'Clinical tools' : 'Patient chart'}</button>)}</div>
          <div className={'workstation' + (!complete ? ' simulation-workstation tool-' + tool : '')}><aside className={'patient-panel panel ' + (mobilePanel === 'Patient' ? 'mobile-visible' : '')}><div className="patient-portrait case-patient-photo" aria-hidden="true"/><div className="patient-details"><h2>{String(brief.opening.name)}</h2><p>{String(brief.opening.age)} years · Outpatient visit</p><blockquote>“{String(brief.opening.complaint)}”</blockquote><h3>Arrival observations</h3><ul className="vitals">{(brief.opening.vitals as string[]).map(v => <li key={v}>{v}</li>)}</ul>{!complete && <><h3>History recorded</h3>{patientReplies.length ? <ul className="chart-evidence">{patientReplies.map(event => <li key={event.id}><button onClick={() => jump(event.id)}>{eventText(event)}</button></li>)}</ul> : <p>No interview responses yet.</p>}
            <h3>Exam and test findings</h3><Findings events={findings} brief={brief} onSource={jump}/>{tab === 'Assessment' && <button className="secondary" onClick={() => visitRoom('plan', true)}>Return to assessment</button>}</>}</div></aside>
          <section className={'timeline-panel panel ' + (mobilePanel === 'Timeline' ? 'mobile-visible' : '')} aria-label="Encounter timeline"><div className="panel-heading"><h2 ref={timelineHeading} tabIndex={-1}>{complete ? 'Encounter replay' : 'Interview with ' + String(brief.opening.name).split(' ')[0]}</h2><span className="saved-tag">Saved to this session</span></div><div className="timeline-filters" aria-label="Timeline filters">{(['All', 'Conversation', 'Tests & exams', 'Plan'] as Filter[]).map(f => <button key={f} aria-pressed={filter === f} className={filter === f ? 'active' : ''} onClick={() => setFilter(f)}>{f}</button>)}</div><div className="timeline" aria-live="polite" aria-relevant="additions">{visibleEvents.length ? visibleEvents.map((event, i) => <div key={event.id} id={'event-' + event.id} tabIndex={-1} className={`timeline-event ${event.actor} ${highlight === event.id ? 'highlighted' : ''}`}><div className="event-meta"><span>{event.type === 'encounter_started' ? 'Opening presentation' : event.actor === 'learner' ? 'You' : event.actor === 'patient' ? String(brief.opening.name).split(' ')[0] : event.type.replaceAll('_', ' ')}</span><time dateTime={event.timestamp}>{time(event.timestamp)}</time></div><p>{eventText(event)}</p>{Boolean(event.payload.status) && <span className="event-status">{String(event.payload.status)}</span>}{i === visibleEvents.length - 1 && <span id="latest-turn"/>}</div>) : <p className="empty-filter">No events in this category yet.</p>}</div>{!complete && <form className="chat-composer" onSubmit={e => void send(e)}><label htmlFor="patient-question">Ask your patient</label>{!patientReplies.length && <div className="question-starters">
            <button type="button" disabled={busy} onClick={() => suggest('What brought you in today?')}>Open the interview</button>
            <button type="button" disabled={busy} onClick={() => suggest('How has the fatigue affected your daily life?')}>Ask about daily life</button>
          </div>}<textarea id="patient-question" ref={chatInput} value={message} maxLength={2000} disabled={busy} onChange={e => setMessage(e.target.value)} placeholder="Type a question in your own words…" rows={3}/><div><span>Synthetic training only — do not enter real patient information</span><button className="primary" disabled={busy || !message.trim()}>{busy ? 'Working…' : 'Send question'}</button></div></form>}</section>
          <aside className={'action-panel panel ' + (mobilePanel === 'Workspace' ? 'mobile-visible' : '')}><div className="panel-heading"><h2 ref={workspaceHeading} tabIndex={-1}>{complete ? 'Clinical workspace' : tool === 'exam' ? 'Examination Bay' : tool === 'lab' ? 'Diagnostics Lab' : 'Care Planning Office'}</h2></div><div hidden={!complete} className="workspace-tabs" aria-label="Action categories">{(['History', 'Examination', 'Tests', 'Assessment'] as const).map(t => <button key={t} aria-pressed={tab === t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>{t}</button>)}</div><div className="workspace-content">{tab === 'History' ? <><p className="eyebrow">THE PATIENT'S STORY</p><h3>Begin with an open question.</h3><p>Use the conversation to explore the presentation, history, and patient’s concerns. The patient can only share information authored for this case.</p><div className="quiet-note"><strong>Practice mode</strong><p>No hints or answer key are shown during the encounter. Feedback becomes available after you submit.</p></div><h3>Information disclosed</h3><p>{encounter.events.filter(e => e.type === 'fact_disclosed').length ? `${new Set(encounter.events.filter(e => e.type === 'fact_disclosed').map(e => e.payload.itemId)).size} authored history topics explored. Review the conversation for the patient’s words.` : 'No history topics disclosed yet.'}</p></> : tab === 'Tests' || tab === 'Examination' ? <><p className="workspace-note">{tab === 'Tests' ? 'Request a test that helps distinguish your working possibilities.' : 'Select an examination to record a finding.'}</p>{brief.actions.filter(a => a.kind === (tab === 'Tests' ? 'test' : 'examination')).map(action => { const result = encounter.events.find(e => (e.type === action.kind + '_resulted' || e.type === action.kind + '_unavailable') && e.payload.itemId === action.id); return <article className="order-card" key={action.id}><h3>{action.label}</h3>{result ? <><span className={result.payload.status === 'unavailable' ? 'draft-tag' : 'teal-tag'}>{String(result.payload.status)}</span><p>{eventText(result)}</p><button className="quiet" onClick={() => jump(result.id)}>Find in timeline</button></> : <><p>{action.available ? 'Available · Authored result' : 'Unavailable · Not authored'}</p><button className="secondary" disabled={busy || complete} onClick={() => void takeAction(action)}>{action.available ? 'Request' : 'Record unavailable'}</button></>}</article>; })}</> : complete ? <><h3>Submission is saved.</h3>{encounter.events.filter(e => e.type === 'diagnosis_submitted' || e.type === 'plan_submitted').map(e => <div className="submitted-plan" key={e.id}><strong>{e.type === 'diagnosis_submitted' ? 'Working diagnosis & rationale' : 'Plan'}</strong>{e.type === 'diagnosis_submitted' && <p>{brief.diagnoses.find(d => d.id === e.payload.itemId)?.label}</p>}<p>{eventText(e)}</p></div>)}<button className="primary" onClick={() => setShowReport(true)}>View debrief</button></> : <form className="assessment-form" onSubmit={e => void submit(e)}><details className="assessment-evidence"><summary>Evidence to use in your rationale</summary>
             <p>{patientReplies.length} patient {patientReplies.length === 1 ? 'response' : 'responses'} recorded.</p>
             {patientReplies.length>0 && <button type="button" className="quiet" onClick={()=>setTool('chart')}>Read interview notes in the chart</button>}
             <Findings events={findings} brief={brief} onSource={jump}/>
          </details><label htmlFor="diagnosis">Working diagnosis</label><select id="diagnosis" required value={diagnosis} disabled={busy} onChange={e => setDiagnosis(e.target.value)}><option value="">Choose an assessment</option>{brief.diagnoses.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}</select><label htmlFor="rationale">Your rationale</label><textarea id="rationale" required maxLength={2000} rows={4} value={rationale} disabled={busy} onChange={e => setRationale(e.target.value)} placeholder="Connect your assessment to the evidence…"/><fieldset disabled={busy}><legend>Management & disposition</legend>{brief.plans.map(plan => <label className="checkbox-label" key={plan.id}><input type="checkbox" checked={plans.includes(plan.id)} onChange={e => setPlans(e.target.checked ? [...plans, plan.id] : plans.filter(p => p !== plan.id))}/><span>{plan.label}</span></label>)}</fieldset><p className="form-footnote">Submitting ends this attempt. You can revisit the saved record or start a fresh attempt.</p><button className="primary" disabled={busy || !diagnosis || !rationale.trim() || !plans.length}>{busy ? 'Preparing debrief…' : 'Complete encounter & debrief'}</button></form>}</div></aside></div></>;
  }
  return <div className={`app-shell clinic-redesign studio${view === 'encounter' && !complete ? ' is-live' : ''}`}>
    <aside className="rail" aria-label="Main navigation">
      <a className="brand" href="#library" onClick={e => { e.preventDefault(); setView('library'); }}><span className="brand-mark" aria-hidden="true"><i/><i/><i/></span><span>ClinicForge</span></a>
      <nav><button className={view === 'library' ? 'nav-item selected' : 'nav-item'} onClick={() => setView('library')}><span aria-hidden="true">▦</span> Case library</button><button className={view === 'history' ? 'nav-item selected' : 'nav-item'} onClick={() => { setView('history'); void perform(async () => { await history(); }); }}><span aria-hidden="true">◷</span> My attempts <span className="count">{attempts.length}</span></button>{encounter && <button className={view === 'encounter' ? 'nav-item selected' : 'nav-item'} onClick={() => setView('encounter')}><span aria-hidden="true">◇</span> Current encounter</button>}<button className={view === 'account' && !registering ? 'nav-item selected' : 'nav-item'} disabled={busy} onClick={() => {setError('');setRegistering(false);setPassword('');setView('account');}}>{username ? 'Account' : 'Log in'}</button>{!username && <button className={view === 'account' && registering ? 'nav-item selected' : 'nav-item'} disabled={busy} onClick={() => {setError('');setRegistering(true);setPassword('');setView('account');}}>Sign up</button>}</nav>
      <div className="profile"><span className="profile-icon">L</span><div>{username ?? "Local learner"}<small>{username ? "Signed in" : "Guest session"}</small></div></div>
    </aside>
    <div className="main-shell">
      <header className="topbar"><span><span className="breadcrumb">{view === 'library' ? 'Case library' : view === 'history' ? 'My attempts' : view === 'account' ? 'Account' : complete ? 'Debrief' : 'Encounter'}</span></span><span className="text-only">Training environment</span></header>
      <main>
        <div className="training-label"><span aria-hidden="true">◇</span> Simulated training case — not for patient care</div>
        {error && !(view === 'encounter' && !complete && tool) && <div className="error-banner" role="alert"><div><strong>We couldn’t complete that request.</strong><p>{error}</p></div><button onClick={() => void perform(async () => { if (encounter && view === 'encounter') setEncounter(await request<Encounter>(`/encounters/${encounter.id}`)); else { setCases(await request<Case[]>('/cases')); await history(); } })}>Refresh</button></div>}
        {loading ? <div className="empty" role="status">Opening your learning workspace…</div> : view === 'account' ? <section className="account-card">
          <h1>{username ? 'Your account' : registering ? 'Create account' : 'Log in'}</h1>
          {username ? <><p>Signed in as <strong>{username}</strong>. Your account keeps your saved practice attempts.</p><button className="secondary" disabled={busy} onClick={() => void changeAccount('logout')}>Sign out</button></> :
            <form onSubmit={e => {e.preventDefault();void changeAccount(registering ? 'register' : 'login');}}>
              <p>Use an account to reopen your saved attempts after signing in again.</p>
              <label htmlFor="account-name">Username</label>
              <input id="account-name" autoComplete="username" required minLength={3} maxLength={32} value={accountName} onChange={e => setAccountName(e.target.value)} disabled={busy}/>
              <label htmlFor="account-password">Password</label>
              <input id="account-password" type="password" autoComplete={registering ? 'new-password' : 'current-password'} required minLength={8} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} disabled={busy}/>
              <div className="account-actions"><button className="primary" disabled={busy}>{registering ? 'Create account' : 'Log in'}</button>
                <button className="quiet" type="button" disabled={busy} onClick={() => {setRegistering(!registering);setPassword('');setError('');}}>{registering ? 'Back to log in' : 'Create an account'}</button></div>
            </form>}
          </section> : view === 'library' ? <>
          {brief ? <article className="case-launch">
            <div className="case-launch-art" aria-hidden="true"/>
            <div className="case-launch-copy">
              <p className="case-kicker">{brief.setting} <span>·</span> {brief.difficulty}</p>
              <h1 ref={mainHeading} tabIndex={-1}>{brief.title}</h1>
              <blockquote>“{String(brief.opening.complaint)}”</blockquote>
              <p className="case-meta">{String(brief.opening.name)} <span>·</span> Age {String(brief.opening.age)} <span>·</span> {brief.estimatedMinutes} min</p>
              <div className="case-launch-actions">
                <button className="primary" disabled={busy} onClick={() => void start()}>{busy ? 'Starting…' : 'Start Simulation'}<span aria-hidden="true">↗</span></button>
                {attempts.find(attempt => attempt.status === 'active') && <button className="secondary" disabled={busy}
                  onClick={() => void reopen(attempts.find(attempt => attempt.status === 'active')!.id)}>Resume last attempt</button>}
              </div>
            </div>
          </article> : <section className="empty"><h1 ref={mainHeading} tabIndex={-1}>Case library</h1><p>No case is available right now.</p></section>}
          {brief && <section className="case-objectives" aria-label="Learning objectives">
            <div className="case-objectives-heading"><h2>What you’ll practice</h2><p>Draft case · Pending clinical review</p></div>
            <ul>{brief.learningObjectives.map(goal => <li key={goal}>{goal}</li>)}</ul>
          </section>}

        </> : view === 'history' ? <><div className="page-heading"><p className="eyebrow">YOUR PRACTICE RECORD</p><h1 ref={mainHeading} tabIndex={-1}>My attempts</h1><p>{username ? 'Saved to your account.' : 'Guest attempts are saved in this browser session.'}</p></div><div className="attempt-list">{attempts.length ? attempts.map(attempt => <article className="attempt-card" key={attempt.id}><div><span className="eyebrow">{attempt.mode} · Text · Version {attempt.caseVersion}</span><h2>{cases.find(c => c.id === attempt.caseId)?.title ?? attempt.caseId}</h2><p>{dateTime(attempt.createdAt)} · {attempt.events.length} recorded events</p></div><span className={attempt.status === 'completed' ? 'teal-tag' : 'draft-tag'}>{attempt.status}</span><div className="attempt-buttons"><button className="secondary" disabled={busy} onClick={() => void reopen(attempt.id)}>{attempt.status === 'completed' ? 'View debrief' : 'Resume'}</button><button className="quiet danger" disabled={busy} onClick={() => { if (window.confirm('Delete this synthetic attempt and its event history? This cannot be undone.')) void perform(async () => { await request(`/encounters/${attempt.id}`, 'DELETE'); if (encounter?.id === attempt.id) setEncounter(null); await history(); }); }}>Delete</button></div></article>) : <div className="empty"><h2>Your practice record starts here.</h2><p>Complete or begin an encounter to see it saved here.</p><button className="primary" onClick={() => setView('library')}>Explore the case</button></div>}</div></> : encounter && brief ? <>
          <div className="encounter-heading"><div><p className="eyebrow">{complete ? 'Completed practice' : brief.setting}</p><h1 ref={mainHeading} tabIndex={-1}>{complete && showReport ? 'Encounter debrief' : brief.title}</h1><p>{String(brief.opening.name)} · Age {String(brief.opening.age)} <span className="dot-separator">·</span> Draft case</p></div><div className="heading-buttons">{complete && <button className="secondary" onClick={() => setShowReport(!showReport)}>{showReport ? 'Open replay' : 'View debrief'}</button>}<button className="secondary" disabled={busy} onClick={() => void start()}>{complete ? 'Try again' : 'New attempt'}</button></div></div>
          {complete && report && showReport ? <div className="report-layout"><div className="report-main"><div className="report-notice"><strong>Draft feedback</strong><p>Feedback is based on your recorded questions and actions.</p></div><div className="section-heading"><h2>Encounter findings</h2><span className="subtle-tag">Rubric {report.rubricVersion}</span></div><div className="criteria-list">{report.criteria.map(criterion => <article className="criterion" key={criterion.criterionId}><div className="criterion-header"><div><span className="eyebrow">{criterion.domain}</span><h3>{criterion.label}</h3></div><span className={'verdict verdict-' + criterion.verdict}>{criterion.verdict.replaceAll('_', ' ')}</span></div>{criterion.criterionId === 'diagnosis' && <p>{criterion.explanation.replace(/^.*?Authored working diagnosis: /, 'The case’s working diagnosis is ')}</p>}
      {criterion.verdict === 'not_observable' && <p>Communication quality is outside this case’s scoring rules.</p>}
      {criterion.evidenceReferences.length > 0 ? <div className="evidence-links">{criterion.evidenceReferences.map((ref, index) => <button key={ref.eventId + index} onClick={() => jump(ref.eventId)}><span aria-hidden="true">⌕</span> {ref.exactQuote ? `“${ref.exactQuote}”` : 'View evidence in replay'}</button>)}</div> : <p className="no-evidence">{criterion.verdict === 'not_observable' ? 'Excluded from the summary count.' : 'No matching action was recorded.'}</p>}</article>)}</div></div><aside className="report-sidebar"><div className="summary-card"><h2>Review summary</h2><div className="score">{report.criteria.filter(item => item.verdict === 'met').length}<span> / {report.criteria.filter(item => item.verdict !== 'not_observable').length}</span></div><p>Assessable criteria met</p><div className="coverage"><span>Evidence coverage</span><strong>{Math.round(report.coverage * 100)}%</strong></div><div className="coverage-bar"><span style={{ width: `${report.coverage * 100}%` }}/></div><small>Coverage shows how much of the rubric could be assessed.</small></div><div className="next-steps"><h2>Next steps</h2>{report.nextSteps.length ? report.nextSteps.map((id, i) => <p key={id}><span>{i + 1}</span>{report.criteria.find(c => c.criterionId === id)?.label}</p>) : <p>Review the evidence for each finding in the encounter replay.</p>}<button className="primary" disabled={busy} onClick={() => void start()}>Start a fresh attempt</button></div><p className="provenance">Draft case · Pending clinical review</p></aside></div> : <>
          {complete ? panels() :
            <div ref={floor} tabIndex={-1}>
              <Suspense fallback={<p role="status">Loading the walkable clinic…</p>}>
                <WalkableClinic key={encounter.id} patient={String(brief.opening.name)}
                  onTask={destination => visitRoom(destination, true)}
                  onBack={() => setTool(null)}
                  onChart={() => setTool('chart')}
                  chartOpen={tool === 'chart'}
                  toolOpen={tool !== null}
                  progress={progress}>
                  <div className="simulation-tool-content" aria-label="Patient station">
                    {error && <p className="simulation-error" role="alert">{error}</p>}
                    {panels()}
                  </div>
                </WalkableClinic>
              </Suspense>
            </div>}</>}
        </> : <div className="empty">Choose a case to begin.</div>}
      </main>
    </div>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
