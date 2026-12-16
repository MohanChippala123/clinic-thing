import os,json,secrets,uuid
from datetime import datetime,timezone
from pathlib import Path
from fastapi import FastAPI,Request,HTTPException,Response
from fastapi.responses import JSONResponse,StreamingResponse
from fastapi.exceptions import RequestValidationError
from .content import CASE,validate_content
from .models import CreateEncounter,Chat,Action,Submit,PublicCase,Brief,EncounterState
from .providers import FixtureEvaluator
from .patient_model import GROQ_MODEL, model_url, patient_reply
from .database import connect_database
from . import accounts
DB=os.getenv('DATABASE_PATH','data/clinicforge.sqlite3')
DATABASE_URL=os.getenv('DATABASE_URL') or os.getenv('POSTGRES_URL')
PUBLIC_HOST=(os.getenv('RAILWAY_PUBLIC_DOMAIN') or os.getenv('VERCEL_PROJECT_PRODUCTION_URL')
             or os.getenv('VERCEL_URL'))
BASE=os.getenv('APP_BASE_URL') or ('https://'+PUBLIC_HOST if PUBLIC_HOST else 'http://127.0.0.1:5174')
ALLOWED_ORIGINS={BASE, *['https://'+host for name in ('VERCEL_URL','VERCEL_PROJECT_PRODUCTION_URL','VERCEL_BRANCH_URL') if (host:=os.getenv(name))]}
if os.getenv('VERCEL') and not DATABASE_URL:
 raise RuntimeError('Vercel requires a durable PostgreSQL DATABASE_URL. Local SQLite is not supported on Vercel.')
if os.getenv('APP_MODE','fixture') != 'fixture':
 raise RuntimeError('Only APP_MODE=fixture is implemented. Live inference is not configured.')
app=FastAPI(title='ClinicForge fixture API',version='0.1.0')
def uid():return str(uuid.uuid4())
def now():return datetime.now(timezone.utc).isoformat()
def connect():
 return connect_database(DB,DATABASE_URL)
validate_content()
@app.middleware('http')
async def boundary(request:Request,call_next):
 request.state.request_id=uid()
 if request.method not in ('GET','HEAD','OPTIONS'):
  if request.headers.get('origin') is not None and request.headers.get('origin') not in ALLOWED_ORIGINS:
   return JSONResponse(status_code=403,content={'code':'origin_rejected','message':'Request origin is not allowed.','retryable':False,'requestId':request.state.request_id})
  if request.headers.get('x-clinicforge')!='1':
   return JSONResponse(status_code=403,content={'code':'csrf_rejected','message':'Missing application request header.','retryable':False,'requestId':request.state.request_id})
  try:
   if len(await request.body())>16384:raise ValueError()
  except ValueError:return JSONResponse(status_code=413,content={'code':'request_too_large','message':'Request exceeds 16 KiB.','retryable':False,'requestId':request.state.request_id})
 token=request.cookies.get('clinicforge_session')
 with connect() as db:
  account=accounts.account_for(db,request.cookies.get(accounts.COOKIE))
  known=db.execute('SELECT id FROM sessions WHERE id=?',(token,)).fetchone() if token else None
  if not known:
   token=secrets.token_urlsafe(32)
   db.execute('INSERT INTO sessions VALUES (?,?)',(token,now()))
 request.state.session=account['owner'] if account else token
 request.state.username=account['username'] if account else None
 response=await call_next(request)
 if not known:response.set_cookie('clinicforge_session',token,httponly=True,samesite='strict',secure=BASE.startswith('https://'),max_age=604800)
 response.headers['X-Request-ID']=request.state.request_id
 response.headers['Cache-Control']='no-store'
 return response
@app.get('/auth/me')
def identity(request:Request):
 return {'username':request.state.username}

@app.post('/auth/register')
def register(body:accounts.Credentials, request:Request, response:Response):
 accounts.limit(request)
 username=accounts.username_for(body)
 salt=secrets.token_hex(16)
 hashed=accounts.password_hash(body.password,salt)
 with connect() as db:
  db.execute('BEGIN IMMEDIATE')
  if db.execute('SELECT username FROM accounts WHERE username=?',(username,)).fetchone():
   raise HTTPException(409,'That username is already taken.')
  owner=uid()
  db.execute('INSERT INTO sessions VALUES (?,?)',(owner,now()))
  db.execute('INSERT INTO accounts VALUES (?,?,?)',(username,salt+':'+hashed,owner))
  previous=request.cookies.get(accounts.COOKIE)
  if previous and len(previous)<=128:
   db.execute('DELETE FROM account_logins WHERE token_hash=?',(accounts.digest(previous),))
  return accounts.sign_in(db,response,username,BASE.startswith('https://'))

@app.post('/auth/login')
def login(body:accounts.Credentials, request:Request, response:Response):
 accounts.limit(request)
 username=accounts.username_for(body)
 with connect() as db:
  row=db.execute('SELECT password_hash FROM accounts WHERE username=?',(username,)).fetchone()
  salt,expected=row['password_hash'].split(':') if row else ('0'*32,'0'*128)
  supplied=accounts.password_hash(body.password,salt)
  if not row or not accounts.hmac.compare_digest(supplied,expected):
   raise HTTPException(401,'Username or password is incorrect.')
  previous=request.cookies.get(accounts.COOKIE)
  if previous and len(previous)<=128:
   db.execute('DELETE FROM account_logins WHERE token_hash=?',(accounts.digest(previous),))
  return accounts.sign_in(db,response,username,BASE.startswith('https://'))

@app.post('/auth/logout')
def logout(request:Request,response:Response):
 token=request.cookies.get(accounts.COOKIE)
 if token and len(token)<=128:
  with connect() as db:
   db.execute('DELETE FROM account_logins WHERE token_hash=?',(accounts.digest(token),))
 response.delete_cookie(accounts.COOKIE,httponly=True,secure=BASE.startswith('https://'),samesite='strict')
 return {'username':None}

@app.exception_handler(HTTPException)
async def http_error(request,exc):
 return JSONResponse(status_code=exc.status_code,content={'code':{404:'not_found',409:'state_conflict',422:'invalid_command',429:'limit_reached',503:'unavailable'}.get(exc.status_code,'request_failed'),'message':str(exc.detail),'retryable':exc.status_code in (409,503),'requestId':request.state.request_id})
@app.exception_handler(RequestValidationError)
async def invalid(request,exc):return await http_error(request,HTTPException(422,'Invalid request. Check fields and limits.'))
@app.exception_handler(Exception)
async def internal_error(request,exc):
 return JSONResponse(status_code=500,content={'code':'internal_error','message':'The service could not complete this request. Your saved attempt can be reopened.','retryable':True,'requestId':getattr(request.state,'request_id','unknown')})
@app.get('/ready')
def readiness():
 with connect() as db:db.execute('SELECT 1').fetchone()
 return {'status':'ready','mode':'fixture','database':'available'}
def load(db,eid,request):
 row=db.execute('SELECT state FROM encounters WHERE id=? AND owner=?',(eid,request.state.session)).fetchone()
 if not row:raise HTTPException(404,'Encounter not found for this session.')
 return json.loads(row['state'])
def save(db,e):db.execute('UPDATE encounters SET state=? WHERE id=?',(json.dumps(e),e['id']))
def event(e,kind,actor,payload,sources=None):
 v={'id':uid(),'encounterId':e['id'],'sequence':len(e['events'])+1,'timestamp':now(),'type':kind,'actor':actor,'payload':payload,'sourceEventIds':sources or []}
 e['events'].append(v);return v

def active(e):
 if e['status'] not in ('created','active'):raise HTTPException(409,'This encounter is frozen after submission.')
 if len(e['events'])>=300:raise HTTPException(429,'Encounter event limit reached. Start a new attempt.')

def replay(db,e,key):return db.execute('SELECT response FROM commands WHERE encounter=? AND key=?',(e['id'],key)).fetchone()
def record(db,e,key):
 save(db,e);db.execute('INSERT INTO commands VALUES (?,?,?)',(e['id'],key,json.dumps(e)))

def card():return {k:CASE[k] for k in PublicCase.model_fields}
@app.get('/health')
def health():return {'status':'ok'}
@app.get('/capabilities')
def capabilities():
 model_enabled = bool(model_url())
 model = GROQ_MODEL if os.getenv('GROQ_API_KEY') else 'Qwen2.5-0.5B-Instruct'
 notice = (f'{model} identifies question topics. Alex’s answers and feedback use authored case facts.'
           if model_enabled else 'Demo mode: deterministic patient responses and draft simulation feedback.')
 return {'mode':'fixture','text':True,'voice':False,'liveInference':model_enabled,'notice':notice}
@app.get('/cases',response_model=list[PublicCase])
def cases():return [card()]
@app.get('/cases/{case_id}/brief',response_model=Brief)
def brief(case_id:str):
 if case_id!=CASE['id']:raise HTTPException(404,'Case not found.')
 return {**card(),'opening':CASE['opening'],'actions':[{k:a[k] for k in ('id','kind','label')}|{'available':a['result'] is not None} for a in CASE['actions']],'diagnoses':CASE['diagnoses'],'plans':CASE['plans']}
@app.get('/encounters',response_model=list[EncounterState])
def history(request:Request):
 with connect() as db:
  return [json.loads(r['state']) for r in db.execute('SELECT state FROM encounters WHERE owner=? ORDER BY rowid DESC LIMIT 30',(request.state.session,))]
@app.post('/encounters',response_model=EncounterState)
def create(body:CreateEncounter,request:Request):
 if body.caseId!=CASE['id']:raise HTTPException(404,'Case not found.')
 with connect() as db:
  db.execute('BEGIN IMMEDIATE')
  if db.execute('SELECT COUNT(*) FROM encounters WHERE owner=?',(request.state.session,)).fetchone()[0]>=30:raise HTTPException(429,'Delete an old attempt before creating another.')
  e={'id':uid(),'caseId':CASE['id'],'caseVersion':CASE['version'],'mode':body.mode,'status':'active','createdAt':now(),'submittedAt':None,'revision':0,'events':[],'evaluation':None}
  event(e,'encounter_started','system',{'text':CASE['opening']['complaint']})
  db.execute('INSERT INTO encounters VALUES (?,?,?)',(e['id'],request.state.session,json.dumps(e)))
  return e
@app.get('/encounters/{eid}',response_model=EncounterState)
def state(eid:str,request:Request):
 with connect() as db:return load(db,eid,request)
@app.get('/encounters/{eid}/events')
def events(eid:str,request:Request,afterSequence:int=0):
 with connect() as db:return [e for e in load(db,eid,request)['events'] if e['sequence']>afterSequence]
@app.post('/encounters/{eid}/chat')
def chat(eid:str,body:Chat,request:Request):
 if not body.message.strip():raise HTTPException(422,'Enter a question.')
 key='chat:'+body.clientMessageId
 with connect() as db:
  e=load(db,eid,request)
  if replay(db,e,key):
   return StreamingResponse(iter(['event: state\ndata: '+json.dumps(e)+'\n\n']),media_type='text/event-stream')
  active(e)
 # Keep the model call outside the database write transaction.
 history=[{'role':'user' if item['actor']=='learner' else 'assistant','content':item['payload']['text']}
          for item in e['events'] if item['type'] in ('learner_utterance_final','patient_utterance_final')]
 try:
  text,facts,source=patient_reply(body.message,history)
 except RuntimeError as exc:
  raise HTTPException(503,str(exc)) from exc
 with connect() as db:
  db.execute('BEGIN IMMEDIATE');e=load(db,eid,request)
  if not replay(db,e,key):
   active(e)
   learner=event(e,'learner_utterance_final','learner',{'text':body.message,'modality':'text','final':True})
   patient=event(e,'patient_utterance_final','patient',{'text':text,'modality':'text','final':True,'responseSource':source})
   for fact in facts:event(e,'fact_disclosed','patient',{'itemId':fact},[learner['id'],patient['id']])
   e['revision']+=1;record(db,e,key)
 return StreamingResponse(iter(['event: state\ndata: '+json.dumps(e)+'\n\n']),media_type='text/event-stream')
@app.post('/encounters/{eid}/actions',response_model=EncounterState)
def action(eid:str,body:Action,request:Request):
 with connect() as db:
  db.execute('BEGIN IMMEDIATE');e=load(db,eid,request)
  if replay(db,e,'action:'+body.idempotencyKey):return e
  active(e)
  if body.expectedRevision!=e['revision']:raise HTTPException(409,'Encounter changed. Refresh and retry.')
  a=next((a for a in CASE['actions'] if a['id']==body.actionId and a['kind']==body.type),None)
  if not a:raise HTTPException(422,'Unknown authored action.')
  if any(v['type']==body.type+'_requested' and v['payload'].get('itemId')==a['id'] for v in e['events']):return e
  req=event(e,body.type+'_requested','learner',{'itemId':a['id'],'text':a['label']})
  event(e,body.type+'_resulted' if a['result'] else body.type+'_unavailable','system',{'itemId':a['id'],'text':a['result'] or 'Unavailable: this result is not authored.','status':'resulted' if a['result'] else 'unavailable'},[req['id']])
  e['revision']+=1;record(db,e,'action:'+body.idempotencyKey);return e
@app.post('/encounters/{eid}/submit',response_model=EncounterState)
def submit(eid:str,body:Submit,request:Request):
 with connect() as db:
  db.execute('BEGIN IMMEDIATE');e=load(db,eid,request)
  if replay(db,e,'submit:'+body.idempotencyKey) or e['status']=='completed':return e
  active(e)
  if body.expectedRevision!=e['revision']:raise HTTPException(409,'Encounter changed. Refresh and retry.')
  if body.diagnosisId not in {d['id'] for d in CASE['diagnoses']} or not set(body.planIds)<={p['id'] for p in CASE['plans']} or len(set(body.planIds))!=len(body.planIds) or not body.rationale.strip():raise HTTPException(422,'Select an authored diagnosis, unique plan actions, and rationale.')
  e['status']='submitted';e['submittedAt']=now()
  event(e,'diagnosis_submitted','learner',{'itemId':body.diagnosisId,'text':body.rationale})
  event(e,'plan_submitted','learner',{'planIds':body.planIds,'text':'; '.join(p['label'] for p in CASE['plans'] if p['id'] in body.planIds)})
  event(e,'encounter_submitted','learner',{})
  e['status']='grading'
  e['evaluation']=FixtureEvaluator().evaluate(e).model_dump()
  e['status']='completed';e['revision']+=1
  event(e,'evaluation_completed','system',{'text':'Draft fixture assessment completed.'})
  record(db,e,'submit:'+body.idempotencyKey);return e
@app.get('/encounters/{eid}/evaluation')
def evaluation(eid:str,request:Request):
 with connect() as db:
  e=load(db,eid,request);return {'status':e['status'],'evaluation':e['evaluation']}
@app.post('/encounters/{eid}/voice-session')
def voice(eid:str,request:Request):
 with connect() as db:load(db,eid,request)
 raise HTTPException(503,'Voice is not implemented in this fixture slice. Continue using text.')
@app.delete('/encounters/{eid}')
def delete(eid:str,request:Request):
 with connect() as db:
  load(db,eid,request);db.execute('DELETE FROM encounters WHERE id=?',(eid,))
 return {'deleted':True}
