// Reviewed relationship batch for Studio 20 Tumblr records and newspaper clips with no relationships.
// Skipped because the text is only hashtags: TUMBLR-00129.
// Skipped for lack of a stated relationship: TUMBLR-00130 (a funding aside with no named actor
// beyond NYU), CLIP-00010 ("University professor" names no institution), CLIP-00014 (OCR fragment
// that does not mention Rosen or a named entity), CLIP-00016 (Rosen named only in a figure of speech).
export const DATE = '2026-12-01';

const IN_AMERICA = { name: 'In America', type: 'Work', description: 'CNN long-form documentary unit' };
const SUBURBANIZATION = { name: 'Suburbanization', type: 'Concept' };
const READ_ALL_ABOUT_IT_PLEASE = { name: 'Read all about it please', type: 'Work' };
const ROCHESTER_DEMOCRAT = { name: 'Rochester Democrat and Chronicle', type: 'Organization' };

export const ROWS = [
  // TUMBLR-00135
  { record: 'TUMBLR-00135', source: 'P1225', type: 'Affiliated With', target: 'O0179', snippet: 'Congrats to Studio 20’s Professor\nJason Samuels' },
  { record: 'TUMBLR-00135', source: 'P1225', type: 'Affiliated With', target: 'O0015', snippet: 'Jason Samuels\nwho recently left BET to join CNN as a lead producer' },
  { record: 'TUMBLR-00135', source: IN_AMERICA, type: 'Published In', target: 'O0015', snippet: 'CNN’s award-winning, long-form documentary unit ‘In America"' },

  // CLIP-00001
  { record: 'CLIP-00001', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'said New York University Journalism Professor Jay Rosen.' },

  // CLIP-00002
  { record: 'CLIP-00002', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'stated New York University Professor Jay Rosen.' },
  { record: 'CLIP-00002', source: 'P0005', type: 'Discusses', target: 'C0047', snippet: 'Rosem defined public journalism as \'a more self-conscious attempt to examine the professional culture of newspapers, stated New York University Professor Jay Rosen.' },

  // CLIP-00003
  { record: 'CLIP-00003', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University professor Jay Rosen' },
  { record: 'CLIP-00003', source: 'P0005', type: 'Discusses', target: SUBURBANIZATION, snippet: 'Jay Rosen has called the trend of suburbanization \'one of the most important stories in American politics\'.' },

  // CLIP-00004 (OCR renders the name as "Ross")
  { record: 'CLIP-00004', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'a journalism professor at New York University' },
  { record: 'CLIP-00004', source: 'P0005', type: 'Affiliated With', target: 'O1616', snippet: 'director of the Project on Public Life and the Press' },

  // CLIP-00005
  { record: 'CLIP-00005', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University professor Jay Rosen' },
  { record: 'CLIP-00005', source: 'P0005', type: 'Pioneered', target: 'C0047', snippet: 'Merritt, along with New York University professor Jay Rosen, helped start the public journalism movement.' },
  { record: 'CLIP-00005', source: 'P0163', type: 'Pioneered', target: 'C0047', snippet: 'Merritt, along with New York University professor Jay Rosen, helped start the public journalism movement.' },

  // CLIP-00006
  { record: 'CLIP-00006', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University journalism professor Jay Rosen' },

  // CLIP-00007
  { record: 'CLIP-00007', source: 'P0030', type: 'Affiliated With', target: 'O0002', snippet: 'the Times is over-conscious about: influence-peddling wounded its Executive Editor Bill Keller' },
  { record: 'CLIP-00007', source: 'P1313', type: 'Affiliated With', target: 'O0002', snippet: 'made life hard for its ombudsman, public editor Clark Hoyt' },

  // CLIP-00008
  { record: 'CLIP-00008', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University journalism professor Jay Rosen' },
  { record: 'CLIP-00008', source: 'P0005', type: 'Discusses', target: 'C0666', snippet: 'Jay Rosen calls \'stakes journalism,\'' },

  // CLIP-00009
  { record: 'CLIP-00009', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University journalism professor Jay Rosen recalled.' },

  // CLIP-00011
  { record: 'CLIP-00011', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'Jay Rosen, New York University professor' },

  // CLIP-00012
  { record: 'CLIP-00012', source: READ_ALL_ABOUT_IT_PLEASE, type: 'Authored By', target: 'P0005', snippet: 'In a recent essay called Read all about it please, media critic and professor Jay Rosen' },

  // CLIP-00013
  { record: 'CLIP-00013', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University professor Jay Rosen' },
  { record: 'CLIP-00013', source: 'P1358', type: 'Affiliated With', target: ROCHESTER_DEMOCRAT, snippet: 'Bob Giles, editor of the Rochester Democrat and Chronicle.' },

  // CLIP-00018
  { record: 'CLIP-00018', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'A press critic and New York University Professor, Jay Rosen' },

  // CLIP-00019
  { record: 'CLIP-00019', source: 'P0005', type: 'Affiliated With', target: 'O1476', snippet: 'Professor Jay Rosen of the New York University journalism department.' },
];
