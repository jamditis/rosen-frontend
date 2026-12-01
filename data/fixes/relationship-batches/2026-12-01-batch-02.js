// Reviewed relationship batch for Studio 20 Tumblr records with no relationships.
// Skipped for empty text: TUMBLR-00056, TUMBLR-00063, TUMBLR-00080.
// Skipped for lack of a stated relationship between named entities: TUMBLR-00053, TUMBLR-00060.
export const DATE = '2026-12-01';

const PATTERN_OF_SUSPICION = { name: 'A Pattern of Suspicion', type: 'Work' };
const WITHOUT_FEAR = { name: 'Without Fear or Favor: The Best in Broadcast Journalism', type: 'Work' };
const TRAVIS_FOX = { name: 'Travis Fox', type: 'Person' };
const JAMES_MATTHEWS = { name: 'James Matthews', type: 'Person' };

export const ROWS = [
  // TUMBLR-00051
  { record: 'TUMBLR-00051', source: 'P1225', type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20 Professor\nJason Samuels' },
  { record: 'TUMBLR-00051', source: 'P1225', type: 'Affiliated With', target: 'O1502', snippet: 'Jason Samuels\nwas the senior producer\u00a0 of digital content for ABC’s “World News”.' },

  // TUMBLR-00054
  { record: 'TUMBLR-00054', source: 'P1225', type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20 Professor\nJason Samuels' },
  { record: 'TUMBLR-00054', source: PATTERN_OF_SUSPICION, type: 'Published In', target: { name: 'Dateline NBC', type: 'Organization' }, snippet: '“A Pattern of Suspicion” - which aired on Dateline NBC in April 2004.' },
  { record: 'TUMBLR-00054', source: WITHOUT_FEAR, type: 'Published In', target: 'O0003', snippet: 'Watch this excerpt from the PBS program ‘Without Fear or Favor. The Best in Broadcast Journalism,“ to see an interview with Samuels.' },
  { record: 'TUMBLR-00054', source: WITHOUT_FEAR, type: 'Mentions', target: 'P1225', snippet: 'Watch this excerpt from the PBS program ‘Without Fear or Favor. The Best in Broadcast Journalism,“ to see an interview with Samuels.' },

  // TUMBLR-00055
  { record: 'TUMBLR-00055', source: { name: 'Boston MediaNEXT', type: 'Organization' }, type: 'Discusses', target: 'O0179', snippet: 'NYU is offering what could be a model for next-gen J-school, its Studio 20 concentration.\n–\nBoston MediaNEXT' },

  // TUMBLR-00064
  { record: 'TUMBLR-00064', source: { name: 'Sarah D. Wire', type: 'Person' }, type: 'Discusses', target: 'O0179', snippet: 'Sarah D. Wire tweeted about Studio 20:' },
  { record: 'TUMBLR-00064', source: 'P0005', type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20 Program Director Jay Rosen' },

  // TUMBLR-00065
  { record: 'TUMBLR-00065', source: 'P0005', type: 'Discusses', target: 'O0179', snippet: 'Professor Jay Rosen\ntalks about Studio 20 near the end.' },
  { record: 'TUMBLR-00065', source: 'W1039', type: 'Discusses', target: 'O0179', snippet: 'Listen to the latest “Rebooting the News” podcast.\nProfessor Jay Rosen\ntalks about Studio 20 near the end.' },

  // TUMBLR-00070
  { record: 'TUMBLR-00070', source: 'P1225', type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20\nProfessor Jason Samuels' },
  { record: 'TUMBLR-00070', source: 'W1271', type: 'Published In', target: 'O2255', snippet: 'the prime time one-hour BET news documentary “Heart of the City: Detroit’s Drop Out Factories.”' },
  { record: 'TUMBLR-00070', source: 'W1271', type: 'Discusses', target: { name: 'Public school dropout crisis', type: 'Concept' }, snippet: 'The program focused on the drop-out crisis in our nation’s public schools system' },

  // TUMBLR-00072
  { record: 'TUMBLR-00072', source: 'P2575', type: 'Affiliated With', target: 'O0002', snippet: 'Jennifer Preston, social media editor of the New York Times' },

  // TUMBLR-00074
  { record: 'TUMBLR-00074', source: 'P0005', type: 'Interviewed', target: 'P0310', snippet: 'Jay Rosen’s interview of Clay Shirky on the Internet and the Press' },
  { record: 'TUMBLR-00074', source: { name: 'Primary Sources', type: 'Work' }, type: 'Published In', target: 'O0049', snippet: 'entire conversation\nfrom NYU’s Primary Sources.' },

  // TUMBLR-00075
  { record: 'TUMBLR-00075', source: JAMES_MATTHEWS, type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20’s\nJames Matthews' },
  { record: 'TUMBLR-00075', source: { name: 'Overseas Press Club Foundation', type: 'Organization' }, type: 'Supports', target: JAMES_MATTHEWS, snippet: 'James Matthews\nwon a scholarship from the\nOversees Press Club Foundation' },

  // TUMBLR-00076
  { record: 'TUMBLR-00076', source: { name: 'Suemedha Sood', type: 'Person' }, type: 'Published In', target: 'O0736', snippet: 'Check out this recently published Village Voice piece on\nwinter CSA shares\nfrom Suemedha Sood.' },

  // TUMBLR-00087
  { record: 'TUMBLR-00087', source: 'P0290', type: 'Affiliated With', target: 'O0049', snippet: 'Dave Winer\n’s appointment as Visiting Scholar at NYU and Studio 20.' },
  { record: 'TUMBLR-00087', source: 'P0290', type: 'Affiliated With', target: 'O0179', snippet: 'Dave Winer\n’s appointment as Visiting Scholar at NYU and Studio 20.' },

  // TUMBLR-00088
  { record: 'TUMBLR-00088', source: 'P1225', type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20 is off to a roaring spring semester start. Professor\nJason Samuels' },
  { record: 'TUMBLR-00088', source: TRAVIS_FOX, type: 'Affiliated With', target: 'O0023', snippet: 'Emmy Award-winning video producer for The Washington Post\nTravis Fox' },
  { record: 'TUMBLR-00088', source: 'P1225', type: 'Discusses', target: TRAVIS_FOX, snippet: 'Travis Fox\n. “His distinctive web video and multimedia stories have been instrumental in establishing a new form of multimedia storytelling on the Internet,” said Samuels.' },

  // TUMBLR-00089
  { record: 'TUMBLR-00089', source: 'P0005', type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20 Director\nJay Rosen' },
  { record: 'TUMBLR-00089', source: 'P0005', type: 'Discusses', target: 'O0002', snippet: '’s take on the New York Times’ decision to charge for its site' },
  { record: 'TUMBLR-00089', source: 'O1142', type: 'Mentions', target: 'P0005', snippet: '’s take on the New York Times’ decision to charge for its site on NPR’s All Things Considered.' },

  // TUMBLR-00090
  { record: 'TUMBLR-00090', source: 'P1225', type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20\nProfessor Jason Samuels' },
  { record: 'TUMBLR-00090', source: 'P1225', type: 'Affiliated With', target: 'O2255', snippet: 'BET\n- Studio 20\nProfessor Jason Samuels\nwill be Executive Producer of the 90-minute live special airing at 9pm ET.' },

  // TUMBLR-00092
  { record: 'TUMBLR-00092', source: 'P0305', type: 'Affiliated With', target: 'O0179', snippet: 'Studio 20 Graduate Student\nMatylda Czarnecka' },
];
