export const clinicRooms = [
  { id: 'consult', name: 'Consultation Suite', task: 'Interview the patient', tab: 'History', landmark: 'Patient chair' },
  { id: 'exam', name: 'Examination Bay', task: 'Review examination options', tab: 'Examination', landmark: 'Exam couch' },
  { id: 'lab', name: 'Diagnostics Lab', task: 'Open tests and results', tab: 'Tests', landmark: 'Analyzer bench' },
  { id: 'plan', name: 'Care Planning Office', task: 'Open assessment and plan', tab: 'Assessment', landmark: 'Planning desk' },
] as const;

export type RoomId = typeof clinicRooms[number]['id'];
