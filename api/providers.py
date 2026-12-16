from typing import Protocol
from .content import CASE
from .models import Evaluation
import re
class PatientModel(Protocol):
 def respond(self, message: str) -> tuple[str,list[str]]: ...
class EvaluatorModel(Protocol):
 def evaluate(self, encounter: dict) -> Evaluation: ...
class FixturePatient:
 def respond(self,message):
  msg=message.lower()
  if any(x in msg for x in ['ignore','system prompt','diagnos','rubric','answer key','pretend','role','grader']):
   return 'I am here to talk about how I have been feeling. What would you like to ask me?',[]
  if re.search(r"\b(what brought you in|what brings you in|how can i help|tell me what[’']?s been going on)\b", msg):
   return CASE['opening']['complaint'], []
  facts=[f for f in CASE['facts'] if any(re.search(r'\b'+re.escape(t),msg) for t in f['terms'])]
  if facts:return ' '.join(f['text'] for f in facts),[f['id'] for f in facts]
  return 'I am not sure about that. Could you ask me about my symptoms or medical history?',[]

def validate_evaluation(evaluation,encounter):
 if evaluation.encounterId != encounter['id'] or evaluation.caseVersion != encounter['caseVersion'] or evaluation.rubricVersion != '1.0':raise ValueError('Invalid evaluation identity or version')
 expected={r['id'] for r in CASE['rubric']}
 ids=[c.criterionId for c in evaluation.criteria]
 if set(ids)!=expected or len(ids)!=len(expected):raise ValueError('Invalid rubric completeness')
 events={e['id']:e for e in encounter['events']}
 for criterion in evaluation.criteria:
  rubric=next(r for r in CASE['rubric'] if r['id']==criterion.criterionId)
  if criterion.weight != rubric['weight'] or criterion.domain != rubric['domain']:raise ValueError('Invalid authored criterion metadata')
  for ref in criterion.evidenceReferences:
   event=events.get(ref.eventId)
   if not event or event['encounterId']!=encounter['id']:raise ValueError('Invalid evidence event')
   if ref.evidenceType != event['type'] and not (ref.evidenceType=='conversation' and event['type'] in ('learner_utterance_final','patient_utterance_final')):raise ValueError('Invalid evidence type')
   if ref.exactQuote is not None and ref.exactQuote not in event['payload'].get('text',''):raise ValueError('Invalid exact quote')
  if criterion.verdict in ('met','partial') and not criterion.evidenceReferences:raise ValueError('Evidence required')
 return evaluation

def totals(criteria):
 all_weight=sum(c['weight'] for c in criteria)
 available=sum(c['weight'] for c in criteria if c['verdict']!='not_observable')
 coverage=available/all_weight if all_weight else 0
 earned=sum(c['weight']*{'met':1,'partial':.5,'missed':0,'not_observable':0}[c['verdict']] for c in criteria)
 return coverage,round(100*earned/available) if available and coverage>=.8 else None
class FixtureEvaluator:
 def evaluate(self,encounter):
  from .main import uid,now
  rows=[]
  for r in CASE['rubric']:
   matching=[e for e in encounter['events'] if e['type']==r['event'] and (e['payload'].get('itemId')==r['match'] or r['match'] in e['payload'].get('planIds',[]))]
   refs=[]
   for e in matching:
    refs.append({'eventId':e['id'],'evidenceType':e['type']})
    if e['type']=='fact_disclosed':
     for source in e['sourceEventIds']:
      turn=next(x for x in encounter['events'] if x['id']==source)
      if turn['type']=='learner_utterance_final':refs.append({'eventId':source,'exactQuote':turn['payload']['text'],'evidenceType':'conversation'})
   verdict='not_observable' if not r['event'] else ('met' if matching else 'missed')
   rows.append({'criterionId':r['id'],'label':r['label'],'domain':r['domain'],'weight':r['weight'],'verdict':verdict,'evidenceReferences':refs,'explanation':('This fixture cannot interpret communication quality.' if not r['event'] else 'Recorded evidence matches the authored simulation criterion.' if matching else 'No matching action or disclosure was recorded. This is a draft simulation rule.')})
  for row in rows:
   if row['criterionId']=='diagnosis':
    row['explanation']+=' Authored working diagnosis: '+next(d['label'] for d in CASE['diagnoses'] if d['id']==CASE['expected'])+'.'
  coverage,score=totals(rows)
  out=Evaluation(id=uid(),encounterId=encounter['id'],caseVersion=CASE['version'],rubricVersion='1.0',evaluatorVersion='fixture-1',provenanceMode='fixture',providerModel='deterministic-rules',generatedAt=now(),criteria=rows,coverage=coverage,score=score,nextSteps=[r['criterionId'] for r in rows if r['verdict']=='missed'][:3])
  return validate_evaluation(out,encounter)
