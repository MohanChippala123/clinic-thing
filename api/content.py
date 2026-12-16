"""Original closed-world draft fixture. Never import into the web bundle."""
CASE = {
 'id':'fatigue-01','version':'1.0','title':'A change in energy','setting':'Outpatient clinic',
 'difficulty':'Foundation','estimatedMinutes':12,'reviewStatus':'draft','reviewedBy':None,'reviewedAt':None,
 'learningObjectives':['Explore the symptom timeline','Request targeted evidence','Explain a working assessment'],
 'opening':{'name':'Alex Morgan','age':34,'complaint':'I have been feeling unusually tired for about two months.',
 'vitals':['BP 118/74 mmHg','Pulse 88/min','Temperature 36.7 °C','SpO₂ 99%','Respiratory rate 16/min']},
 'facts':[
  {'id':'timeline','terms':['when','how long','start','began','onset','timeline'],'text':'It started about two months ago and has gradually become more noticeable.'},
  {'id':'impact','terms':['affect','work','activity','exercise','stairs','breath'],'text':'I get worn out climbing stairs. I can still work, but I need more breaks.'},
  {'id':'bleeding','terms':['bleed','blood loss','stool','gastrointestinal','bowel'],'text':'I have noticed occasional blood when passing stool over the last few months.'},
  {'id':'redflags','terms':['chest','faint','black stool','dizz','pass out'],'text':'I have not fainted or had chest pain. I have not noticed black stools.'},
  {'id':'medications','terms':['medic','drug','supplement','allerg'],'text':'I do not take regular medicines or supplements. I have no known medicine allergies.'},
  {'id':'diet','terms':['diet','eat','food','appetite'],'text':'My appetite is unchanged. I eat a mixed diet.'},
  {'id':'concern','terms':['worr','concern','hoping','feel about'],'text':'I am worried because I used to have much more energy. I would like to understand what is going on.'}
 ],
 'actions':[
  {'id':'exam-general','kind':'examination','label':'General examination','result':'Alert and comfortable at rest. Mild conjunctival pallor. No additional findings are authored.'},
  {'id':'cbc','kind':'test','label':'Complete blood count','result':'Hemoglobin 9.8 g/dL; MCV 72 fL; WBC 6.4 ×10⁹/L; platelets 340 ×10⁹/L.'},
  {'id':'ferritin','kind':'test','label':'Serum ferritin','result':'Ferritin 7 ng/mL.'},
  {'id':'tsh','kind':'test','label':'Thyroid-stimulating hormone','result':'TSH 2.1 mIU/L.'},
  {'id':'imaging','kind':'test','label':'Abdominal imaging','result':None}
 ],
 'diagnoses':[{'id':'iron-deficiency','label':'Iron deficiency anemia'},{'id':'hypothyroidism','label':'Hypothyroidism'},{'id':'sleep-related','label':'Sleep-related fatigue'},{'id':'uncertain','label':'Uncertain — needs further assessment'}],
 'expected':'iron-deficiency',
 'plans':[{'id':'cause','label':'Arrange assessment of the bleeding history and underlying cause'},{'id':'followup','label':'Arrange timely follow-up and discuss return precautions'},{'id':'discussion','label':'Discuss findings and treatment options with a supervising clinician'},{'id':'dismiss','label':'Discharge with no further follow-up'}],
 'rubric':[
  {'id':'history','label':'Explore the symptom timeline','domain':'History','weight':1,'event':'fact_disclosed','match':'timeline'},
  {'id':'bleeding','label':'Explore potential blood loss','domain':'History','weight':1,'event':'fact_disclosed','match':'bleeding'},
  {'id':'testing','label':'Request a complete blood count','domain':'Investigation','weight':1,'event':'test_resulted','match':'cbc'},
  {'id':'stores','label':'Request ferritin','domain':'Investigation','weight':1,'event':'test_resulted','match':'ferritin'},
  {'id':'diagnosis','label':'Select the authored working diagnosis','domain':'Assessment','weight':1,'event':'diagnosis_submitted','match':'iron-deficiency'},
  {'id':'cause','label':'Plan assessment of the underlying cause','domain':'Plan','weight':1,'event':'plan_submitted','match':'cause'},
  {'id':'followup','label':'Plan follow-up and return precautions','domain':'Plan','weight':1,'event':'plan_submitted','match':'followup'},
  {'id':'communication','label':'Communication quality','domain':'Communication','weight':1,'event':None,'match':None}
 ]
}
def validate_content():
 assert CASE['expected'] in {d['id'] for d in CASE['diagnoses']}
 for field in ['facts','actions','diagnoses','plans','rubric']:
  ids=[v['id'] for v in CASE[field]]
  assert len(ids)==len(set(ids)), field
 assert CASE['reviewStatus'] in ('draft','reviewed')
 if CASE['reviewStatus']=='reviewed':
  assert CASE['reviewedBy'] and CASE['reviewedAt'], 'Human review metadata required'
 assert CASE['version'] and CASE['id']
 targets={
  'fact_disclosed':{f['id'] for f in CASE['facts']},
  'test_resulted':{a['id'] for a in CASE['actions'] if a['kind']=='test' and a['result'] is not None},
  'examination_resulted':{a['id'] for a in CASE['actions'] if a['kind']=='examination' and a['result'] is not None},
  'diagnosis_submitted':{d['id'] for d in CASE['diagnoses']},
  'plan_submitted':{p['id'] for p in CASE['plans']}
 }
 for rubric in CASE['rubric']:
  assert rubric['weight']>0
  if rubric['event'] is not None:
   assert rubric['match'] in targets[rubric['event']], 'Dangling rubric target'
 for action in CASE['actions']:
  assert action['kind'] in ('examination','test') and 'result' in action
 for fact in CASE['facts']:
  assert fact['text'] and fact['terms']
if __name__=='__main__':
 validate_content();print('Content integrity passed. Clinical review: draft.')
