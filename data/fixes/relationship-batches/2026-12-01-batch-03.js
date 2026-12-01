// Reviewed relationship batch for Studio 20 Tumblr records with no relationships.
// Skipped for empty text: TUMBLR-00122, TUMBLR-00127, TUMBLR-00128.
// Skipped because the text is only hashtags: TUMBLR-00107, TUMBLR-00111, TUMBLR-00112, TUMBLR-00115.
export const DATE = '2026-12-01';

const QUEST_FOR_INNOCENCE = { name: 'The Quest for Innocence and the Loss of Reality in Political Journalism', type: 'Work' };
const SUEMEDHA_SOOD = { name: 'Suemedha Sood', type: 'Person' };
const JAMES_MATTHEWS = { name: 'James Matthews', type: 'Person' };
const BE_COUNTED = { name: 'Be counted: Black America and the 2010 Census', type: 'Work' };

export const ROWS = [
  // TUMBLR-00095
  { record: 'TUMBLR-00095', source: 'P0005', type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20 Director\nJay Rosen' },
  { record: 'TUMBLR-00095', source: 'O0213', type: 'Mentions', target: 'P0005', snippet: 'Jay Rosen\nwas invited to Tea with The Economist to discuss the future of news.' },

  // TUMBLR-00097
  { record: 'TUMBLR-00097', source: 'P0005', type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20 Director\nJay Rosen' },
  { record: 'TUMBLR-00097', source: 'P0005', type: 'Discusses', target: 'C0586', snippet: 'Jay Rosen\ndiscuss crowdsourcing in journalism' },
  { record: 'TUMBLR-00097', source: { name: 'Social Media Week', type: 'Event' }, type: 'Mentions', target: 'P0005', snippet: 'Jay Rosen\ndiscuss crowdsourcing in journalism as part of a panel during\nSocial Media Week' },

  // TUMBLR-00101
  { record: 'TUMBLR-00101', source: 'P0306', type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20 student\nAnjali Khosla Mullany' },
  { record: 'TUMBLR-00101', source: 'P0306', type: 'Affiliated With', target: 'O0214', snippet: 'Anjali Khosla Mullany\nis social media consultant for the New York Daily News' },

  // TUMBLR-00102
  { record: 'TUMBLR-00102', source: 'P0005', type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20 Director\nJay Rosen' },
  { record: 'TUMBLR-00102', source: QUEST_FOR_INNOCENCE, type: 'Authored By', target: 'P0005', snippet: 'Jay Rosen\nbegan writing at his\nPressThink\nblog again. Read his first post,\nThe Quest for Innocence and the Loss of Reality in Political Journalism' },
  { record: 'TUMBLR-00102', source: QUEST_FOR_INNOCENCE, type: 'Published In', target: 'O0033', snippet: 'PressThink\nblog again. Read his first post,\nThe Quest for Innocence and the Loss of Reality in Political Journalism' },

  // TUMBLR-00106
  { record: 'TUMBLR-00106', source: SUEMEDHA_SOOD, type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20 student\nSuemedha Sood' },
  { record: 'TUMBLR-00106', source: SUEMEDHA_SOOD, type: 'Published In', target: 'O0736', snippet: 'Suemedha Sood\nfreelances for the Village Voice.' },

  // TUMBLR-00113
  { record: 'TUMBLR-00113', source: JAMES_MATTHEWS, type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20\'s James Matthews to intern in Brazil' },
  { record: 'TUMBLR-00113', source: { name: 'Overseas Press Club Foundation', type: 'Organization' }, type: 'Supports', target: JAMES_MATTHEWS, snippet: 'James  Matthews\nhas won the\nOverseas Press Club Foundation\nEmanuel R. Freedman scholarship.' },
  { record: 'TUMBLR-00113', source: JAMES_MATTHEWS, type: 'Affiliated With', target: 'O0068', snippet: 'selected for  the Reuters\nAmericas Journalism Summer Internship\nand will spend  summer 2010 reporting from Reuters’ Sao Paulo bureau in Brazil.' },

  // TUMBLR-00114
  { record: 'TUMBLR-00114', source: 'P1226', type: 'Discusses', target: 'W0059', snippet: 'Yvonne Latty\n’s video invites you to learn and practice hyperlocal journalism at The Local East Village.' },
  { record: 'TUMBLR-00114', source: 'P1226', type: 'Discusses', target: 'C0372', snippet: 'Yvonne Latty\n’s video invites you to learn and practice hyperlocal journalism' },

  // TUMBLR-00116
  { record: 'TUMBLR-00116', source: 'P0005', type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20 Director\nJay Rosen' },
  { record: 'TUMBLR-00116', source: 'P0290', type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20 Director\nJay Rosen\nand Visiting Scholar\nDave Winer' },
  { record: 'TUMBLR-00116', source: 'W1039', type: 'Discusses', target: 'O0179', snippet: 'discuss the program’s\ncollaboration\nwith the New York Times on their weekly podcast,\nRebooting the News' },
  { record: 'TUMBLR-00116', source: 'W1039', type: 'Discusses', target: 'O0002', snippet: 'collaboration\nwith the New York Times on their weekly podcast,\nRebooting the News' },

  // TUMBLR-00118
  { record: 'TUMBLR-00118', source: 'P1225', type: 'Affiliated With', target: 'O0179', snippet: 'Catch Studio 20 professor\'s latest work\nProfessor\nJason Samuels' },
  { record: 'TUMBLR-00118', source: 'P1225', type: 'Affiliated With', target: 'O2255', snippet: 'Jason Samuels\n’ latest project for\nBET' },
  { record: 'TUMBLR-00118', source: BE_COUNTED, type: 'Published In', target: 'O2255', snippet: 'BET\nwill air on Sunday at  noon. This half-hour special - “Be counted: Black America and the 2010  Census”' },
  { record: 'TUMBLR-00118', source: BE_COUNTED, type: 'Discusses', target: { name: '2010 United States Census', type: 'Event' }, snippet: 'a compelling look at the importance of the 2010 census  to urban communities.' },

  // TUMBLR-00119
  { record: 'TUMBLR-00119', source: 'E0352', type: 'Mentions', target: 'P0005', snippet: 'Jay Rosen\nrecently spoke on a\nSXSWi panel\non the Future of Context' },
  { record: 'TUMBLR-00119', source: 'E0352', type: 'Mentions', target: 'P1838', snippet: 'SXSWi panel\non the Future of Context with Matt Thompson and Tristan Harris.' },
  { record: 'TUMBLR-00119', source: 'E0352', type: 'Mentions', target: 'P1839', snippet: 'SXSWi panel\non the Future of Context with Matt Thompson and Tristan Harris.' },
  { record: 'TUMBLR-00119', source: 'P1836', type: 'Published In', target: 'O0304', snippet: 'Steve Myers\nliveblogged\nit on Poynter' },

  // TUMBLR-00123
  { record: 'TUMBLR-00123', source: 'W1070', type: 'Discusses', target: 'C1082', snippet: 'The Colbert Report looking at fact checking on Sunday shows.' },
  { record: 'TUMBLR-00123', source: 'W1070', type: 'Mentions', target: 'P0168', snippet: 'Sunday Morning Fact-Checking - Jake Tapper & Bill Adair' },
  { record: 'TUMBLR-00123', source: 'W1070', type: 'Mentions', target: 'P2164', snippet: 'Sunday Morning Fact-Checking - Jake Tapper & Bill Adair' },

  // TUMBLR-00124
  { record: 'TUMBLR-00124', source: 'P0005', type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20 Director\nJay Rosen' },
  { record: 'TUMBLR-00124', source: 'P0005', type: 'Discusses', target: { name: 'Self-informing public', type: 'Concept' }, snippet: 'Jay Rosen\nspoke on the topic of the self-informing public' },
  { record: 'TUMBLR-00124', source: { name: '140 Characters Conference', type: 'Event' }, type: 'Mentions', target: 'P0005', snippet: 'Jay Rosen\nspoke on the topic of the self-informing public at the\n140 Characters\nconference.' },

  // TUMBLR-00125
  { record: 'TUMBLR-00125', source: { name: 'David Friedman', type: 'Person' }, type: 'Affiliated With', target: 'O1649', snippet: 'David Friedman\n, Senior Video Producer for\nmsnbc.com' },
];
