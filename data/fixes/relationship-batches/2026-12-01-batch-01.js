// Reviewed relationship batch for Studio 20 Tumblr records with no relationships.
// Skipped for lack of a stated relationship: TUMBLR-00003, TUMBLR-00006.
export const DATE = '2026-12-01';

const EURO_SONG = { name: 'The Euro Crisis Song', type: 'Work' };
const FRACKING_SONG = { name: 'My Water’s On Fire Tonight (The Fracking Song)', type: 'Work' };
const FEISAL = { name: 'Feisal Abdul Rauf', type: 'Person' };
const DEAN_OLSHER = { name: 'Dean Olsher', type: 'Person' };
const MINDCASTING = { name: 'Mindcasting', type: 'Concept' };
const HEART_OF_THE_CITY = { name: 'Heart of the City', type: 'Work' };

export const ROWS = [
  // TUMBLR-00002
  { record: 'TUMBLR-00002', source: EURO_SONG, type: 'Published In', target: 'O0158', snippet: 'The Euro Crisis Song, brought to you by The Guardian and Studio 20.' },
  { record: 'TUMBLR-00002', source: EURO_SONG, type: 'Published In', target: 'O0179', snippet: 'The Euro Crisis Song, brought to you by The Guardian and Studio 20.' },

  // TUMBLR-00004
  { record: 'TUMBLR-00004', source: FRACKING_SONG, type: 'Published In', target: 'O0179', snippet: 'Studio 20 & ProPublica present….\nMy Water’s On Fire Tonight (The Fracking Song).' },
  { record: 'TUMBLR-00004', source: FRACKING_SONG, type: 'Published In', target: 'O0115', snippet: 'Studio 20 & ProPublica present….\nMy Water’s On Fire Tonight (The Fracking Song).' },
  { record: 'TUMBLR-00004', source: { name: 'Abrahm Lustgarten', type: 'Person' }, type: 'Affiliated With', target: 'O0115', snippet: 'by Abrahm Lustgarten and the rest of ProPublica’s frack squad.' },

  // TUMBLR-00005
  { record: 'TUMBLR-00005', source: 'P0762', type: 'Affiliated With', target: 'O0002', snippet: 'David Carr\n, New York Times.' },
  { record: 'TUMBLR-00005', source: 'P0762', type: 'Discusses', target: FRACKING_SONG, snippet: 'Investigative reporting with a back beat.\nDavid Carr\n, New York Times. May 11th, 2011 via Twitter, after seeing My Water’s on Fire Tonight.' },

  // TUMBLR-00009
  { record: 'TUMBLR-00009', source: 'P1225', type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20 Professor Jason Samuels produced Soledad O\'Brien’s live one-hour exclusive interview' },
  { record: 'TUMBLR-00009', source: 'P1225', type: 'Affiliated With', target: 'O0015', snippet: 'last night on CNN, Studio 20 Professor Jason Samuels produced Soledad O\'Brien’s live one-hour exclusive interview' },
  { record: 'TUMBLR-00009', source: 'P0109', type: 'Interviewed', target: FEISAL, snippet: 'Soledad O\'Brien’s live one-hour exclusive interview with Imam Feisal of the controversial Park 51 project' },
  { record: 'TUMBLR-00009', source: FEISAL, type: 'Affiliated With', target: { name: 'Park51', type: 'Organization' }, snippet: 'Imam Feisal of the controversial Park 51 project' },

  // TUMBLR-00017
  { record: 'TUMBLR-00017', source: 'P2515', type: 'Affiliated With', target: 'O0179', snippet: 'Congratulations to Studio 20’s Tim Stenovec for getting his Local East Village video' },
  { record: 'TUMBLR-00017', source: 'P2515', type: 'Published In', target: 'O0034', snippet: 'Tim Stenovec for getting his Local East Village video on a makeshift Hare Krishna center\npicked up\nby the Huffington Post!' },

  // TUMBLR-00020
  { record: 'TUMBLR-00020', source: { name: 'The Studio 20 @ NYU Explainer', type: 'Work' }, type: 'Discusses', target: 'O0179', snippet: 'Wonder why we say Studio 20 is unlike any other journalism program out there? Curious about what we do?' },

  // TUMBLR-00039
  { record: 'TUMBLR-00039', source: 'P0005', type: 'Affiliated With', target: 'O0179', snippet: 'Listen to an interview with Studio 20 Professor Jay Rosen from the Blog World and New Media Expo in Las Vegas.' },
  { record: 'TUMBLR-00039', source: 'P0005', type: 'Discusses', target: 'O0179', snippet: 'Rosen talks about the Studio 20 program near the end.' },

  // TUMBLR-00040
  { record: 'TUMBLR-00040', source: 'W1039', type: 'Authored By', target: 'P0005', snippet: 'A weekly podcast on news and technology with Studio 20 Professor Jay Rosen and Dave Winer.' },
  { record: 'TUMBLR-00040', source: 'W1039', type: 'Authored By', target: 'P0290', snippet: 'A weekly podcast on news and technology with Studio 20 Professor Jay Rosen and Dave Winer.' },

  // TUMBLR-00041
  { record: 'TUMBLR-00041', source: DEAN_OLSHER, type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20 Professor Dean Olsher is also a musician.' },

  // TUMBLR-00042
  { record: 'TUMBLR-00042', source: DEAN_OLSHER, type: 'Affiliated With', target: 'O0179', snippet: 'This question is at the heart of Studio 20\nProfessor Dean Olsher\n’s debut book.' },

  // TUMBLR-00043
  { record: 'TUMBLR-00043', source: 'W1043', type: 'Authored By', target: 'P0005', snippet: 'What’s an explainer? Studio 20\nProfessor Jay Rosen\nexplores a new niche in journalism.\nRead his detailed post' },
  { record: 'TUMBLR-00043', source: 'W1043', type: 'Published In', target: 'O0033', snippet: 'Read his detailed post\non PressThink.' },
  { record: 'TUMBLR-00043', source: 'P0005', type: 'Discusses', target: 'C1047', snippet: 'What’s an explainer? Studio 20\nProfessor Jay Rosen\nexplores a new niche in journalism.' },

  // TUMBLR-00044
  { record: 'TUMBLR-00044', source: 'P0005', type: 'Affiliated With', target: 'O0179', snippet: 'Keep up with Studio 20 on Twitter.\nProfessors\nJay Rosen\nand\nJason Samuels' },
  { record: 'TUMBLR-00044', source: 'P1225', type: 'Affiliated With', target: 'O0179', snippet: 'Keep up with Studio 20 on Twitter.\nProfessors\nJay Rosen\nand\nJason Samuels' },

  // TUMBLR-00045
  { record: 'TUMBLR-00045', source: 'P0005', type: 'Affiliated With', target: 'O0049', snippet: 'I teach journalism at NYU, write the blog PressThink' },
  { record: 'TUMBLR-00045', source: 'P0005', type: 'Published In', target: 'O0033', snippet: 'I teach journalism at NYU, write the blog PressThink' },
  { record: 'TUMBLR-00045', source: 'P0005', type: 'Affiliated With', target: 'O0456', snippet: 'write the blog PressThink, direct NewAssignment.Net, and try to grok new media.' },
  { record: 'TUMBLR-00045', source: 'P0005', type: 'Affiliated With', target: 'O0179', snippet: 'Jay Rosen, Studio 20 Professor' },

  // TUMBLR-00046
  { record: 'TUMBLR-00046', source: 'P0005', type: 'Originated By', target: MINDCASTING, snippet: 'On Twitter, mindcasting is the new lifecasting\nThe L.A. TImes interviewed Studio 20\nProfessor Jay Rosen\nabout the term he coined' },
  { record: 'TUMBLR-00046', source: 'P0005', type: 'Affiliated With', target: 'O0179', snippet: 'The L.A. TImes interviewed Studio 20\nProfessor Jay Rosen' },

  // TUMBLR-00047
  { record: 'TUMBLR-00047', source: 'P0005', type: 'Discusses', target: 'C1200', snippet: 'traditional reporters from really exploring what the Web — the two-way Web, the read-write, back-and-forth nature of the Web — can do for their reporting.' },
  { record: 'TUMBLR-00047', source: 'P0005', type: 'Affiliated With', target: 'O0179', snippet: 'Jay Rosen\n, Studio 20 Professor.' },

  // TUMBLR-00048
  { record: 'TUMBLR-00048', source: 'P1225', type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20 Professor\nJason Samuels\nwas named senior producer' },
  { record: 'TUMBLR-00048', source: HEART_OF_THE_CITY, type: 'Published In', target: { name: 'Black Entertainment Television', type: 'Organization' }, snippet: 'Heart of the City\n,” a prime time documentary airing on Black Entertainment Television.' },

  // TUMBLR-00049
  { record: 'TUMBLR-00049', source: 'P0005', type: 'Discusses', target: 'C0614', snippet: 'Watch Studio 20\nProfessor Jay Rosen\ndiscuss the ethic of the link.' },
  { record: 'TUMBLR-00049', source: 'P0005', type: 'Affiliated With', target: 'O0179', snippet: 'Watch Studio 20\nProfessor Jay Rosen' },

  // TUMBLR-00050
  { record: 'TUMBLR-00050', source: 'W1039', type: 'Authored By', target: 'P0005', snippet: 'Professor Jay Rosen\n,\nDave Winer\nand special guest\nJeff Jarvis\ndiscuss live web search, web sites becoming streams, and Studio 20 on their weekly podcast,\nRebooting The News' },
  { record: 'TUMBLR-00050', source: 'W1039', type: 'Authored By', target: 'P0290', snippet: 'Professor Jay Rosen\n,\nDave Winer\nand special guest\nJeff Jarvis\ndiscuss live web search, web sites becoming streams, and Studio 20 on their weekly podcast,\nRebooting The News' },
  { record: 'TUMBLR-00050', source: 'W1039', type: 'Mentions', target: 'P0010', snippet: 'Dave Winer\nand special guest\nJeff Jarvis\ndiscuss live web search' },
  { record: 'TUMBLR-00050', source: 'P0005', type: 'Discusses', target: 'O0179', snippet: 'discuss live web search, web sites becoming streams, and Studio 20 on their weekly podcast' },
];
