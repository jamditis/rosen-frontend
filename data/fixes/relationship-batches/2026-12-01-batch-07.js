// Reviewed relationship batch for newspaper clips with no relationships.
// No record is skipped. Most of these clips are a single quoted sentence, so several carry only
// Rosen's NYU affiliation: the war, convention, and Kennedy stories they come from are named in
// the titles, not in the clipped text. CLIP-00080 and CLIP-00081 say "the New York University
// journalism department", so they link O1476; CLIP-00079's "Graduate School of Journalism" links
// O1313. CLIP-00071 cites "Professor Jay Rosen of New York University, in a 20th Century Fund
// study on the 1992 election", so it is Published In a new Twentieth Century Fund entity.
// CLIP-00082 to CLIP-00084 name a Salon essay, not PressThink, so they do not link W0227.
// CLIP-00085 to CLIP-00087 link the "rollback" theory to C0406 Press Rollback, which already
// carries Rosen's Originated By row in RECORD-00401.
export const DATE = '2026-12-01';

const TWENTIETH_CENTURY_FUND = { name: 'Twentieth Century Fund', type: 'Organization', description: 'Public policy research foundation, later The Century Foundation' };
const INSIDE_PRIME_TIME = { name: 'Inside Prime Time', type: 'Work', description: 'Book by Todd Gitlin on network television' };
const BILL_MAXWELL = { name: 'Bill Maxwell', type: 'Person', description: 'Columnist, St. Petersburg Times' };
const JAY_BLACK = { name: 'Jay Black', type: 'Person', description: 'Poynter-Jamison Chair in Media Ethics and Press Policy, University of South Florida' };
const USF = { name: 'University of South Florida', type: 'Organization', description: 'University' };

export const ROWS = [
  // CLIP-00066
  { record: 'CLIP-00066', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University professor Jay Rosen' },

  // CLIP-00067
  { record: 'CLIP-00067', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University professor Jay Rosen' },

  // CLIP-00068
  { record: 'CLIP-00068', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University Journalism Professor Jay Rosen' },

  // CLIP-00069
  { record: 'CLIP-00069', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University Journalism Professor Jay Rosen' },

  // CLIP-00070
  { record: 'CLIP-00070', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University journalism professor Jay Rosen' },

  // CLIP-00071
  { record: 'CLIP-00071', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'Professor Jay Rosen of New York University' },
  { record: 'CLIP-00071', source: 'P0005', type: 'Published In', target: TWENTIETH_CENTURY_FUND, snippet: 'Professor Jay Rosen of New York University, in a 20th Century Fund study on the 1992 election' },

  // CLIP-00072
  { record: 'CLIP-00072', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University journalism professor Jay Rosen' },

  // CLIP-00073
  { record: 'CLIP-00073', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'Jay Rosen of New York University' },
  { record: 'CLIP-00073', source: 'P0446', type: 'Affiliated With', target: 'O0764', snippet: 'Todd Gitlin, author of Inside Prime Time, of the University of California, Berkeley' },
  { record: 'CLIP-00073', source: INSIDE_PRIME_TIME, type: 'Authored By', target: 'P0446', snippet: 'Todd Gitlin, author of Inside Prime Time' },

  // CLIP-00075
  { record: 'CLIP-00075', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University journalism professor Jay Rosen' },
  { record: 'CLIP-00075', source: 'P0047', type: 'Quoted', target: 'P0005', snippet: 'Auletta warned of the erosion of public trust in journalists, and concluded with a prediction from New York University journalism professor Jay Rosen' },

  // CLIP-00077
  { record: 'CLIP-00077', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University professor Dr. Jay Rosen' },
  { record: 'CLIP-00077', source: 'P0160', type: 'Affiliated With', target: 'O0023', snippet: 'Washington Post political columnist David Broder' },
  { record: 'CLIP-00077', source: BILL_MAXWELL, type: 'Affiliated With', target: 'O0502', snippet: 'St. Petersburg Times columnist Bill Maxwell' },
  { record: 'CLIP-00077', source: JAY_BLACK, type: 'Affiliated With', target: USF, snippet: 'Dr. Jay Black, the Poynter-Jamison Chair in Media Ethics and Press Policy at the University of South Florida' },

  // CLIP-00078
  { record: 'CLIP-00078', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University journalism professor Jay Rosen' },

  // CLIP-00079
  { record: 'CLIP-00079', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'Professor Jay Rosen of the New York University Graduate School of Journalism' },

  // CLIP-00080
  { record: 'CLIP-00080', source: 'P0005', type: 'Affiliated With', target: 'O1476', snippet: 'professor Jay Rosen of the New York University journalism department' },

  // CLIP-00081
  { record: 'CLIP-00081', source: 'P0005', type: 'Affiliated With', target: 'O1476', snippet: 'professor Jay Rosen of the New York University journalism department' },

  // CLIP-00082
  { record: 'CLIP-00082', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'NYU journalism professor Jay Rosen' },
  { record: 'CLIP-00082', source: 'P0005', type: 'Discusses', target: 'P0180', snippet: 'Jay Rosen, who studied under Postman, said in an essay' },
  { record: 'CLIP-00082', source: 'P0005', type: 'Published In', target: 'O0030', snippet: 'said in an essay posted Friday on the Internet magazine Salon' },

  // CLIP-00083
  { record: 'CLIP-00083', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'NYU journalism professor Jay Rosen' },
  { record: 'CLIP-00083', source: 'P0005', type: 'Discusses', target: 'P0180', snippet: 'Jay Rosen, who studied under Postman, said in an essay' },
  { record: 'CLIP-00083', source: 'P0005', type: 'Published In', target: 'O0030', snippet: 'said in an essay posted Friday on the Internet magazine Salon' },

  // CLIP-00084
  { record: 'CLIP-00084', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'NYU journalism professor Jay Rosen' },
  { record: 'CLIP-00084', source: 'P0005', type: 'Discusses', target: 'P0180', snippet: 'Jay Rosen, who studied under Mr. Postman, said in an essay' },
  { record: 'CLIP-00084', source: 'P0005', type: 'Published In', target: 'O0030', snippet: 'said in an essay posted Friday on the Internet magazine Salon' },

  // CLIP-00085
  { record: 'CLIP-00085', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University journalism professor Jay Rosen' },
  { record: 'CLIP-00085', source: 'P0005', type: 'Discusses', target: 'P0764', snippet: 'Being an incompetent communicator was both his job description and a Bush administration strategy to geld the media, according to New York University journalism professor Jay Rosen.' },
  { record: 'CLIP-00085', source: 'P0005', type: 'Originated By', target: 'C0406', snippet: 'In his “rollback” theory, Rosen suggested' },
  { record: 'CLIP-00085', source: 'P0005', type: 'Discusses', target: 'O0448', snippet: 'Rosen suggested that the Bush administration wanted to “downgrade the press as a player within the executive branch' },

  // CLIP-00086
  { record: 'CLIP-00086', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University journalism professor Jay Rosen' },
  { record: 'CLIP-00086', source: 'P0005', type: 'Discusses', target: 'P0764', snippet: 'Being an incompetent communicator was both his job description and a Bush administration strategy to geld the media, according to New York University journalism professor Jay Rosen.' },
  { record: 'CLIP-00086', source: 'P0005', type: 'Originated By', target: 'C0406', snippet: 'In his “rollback” theory, Rosen suggested' },
  { record: 'CLIP-00086', source: 'P0005', type: 'Discusses', target: 'O0448', snippet: 'Rosen suggested that the Bush administration wanted to “downgrade the press as a player within the executive branch' },

  // CLIP-00087
  { record: 'CLIP-00087', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University journalism professor Jay Rosen' },
  { record: 'CLIP-00087', source: 'P0005', type: 'Discusses', target: 'P0764', snippet: 'Being an incompetent communicator was both his job description and a Bush administration strategy to geld the media, according to New York University journalism professor Jay Rosen.' },
  { record: 'CLIP-00087', source: 'P0005', type: 'Originated By', target: 'C0406', snippet: 'In his “rollback” theory, Rosen suggested' },
  { record: 'CLIP-00087', source: 'P0005', type: 'Discusses', target: 'O0448', snippet: 'Rosen suggested that the Bush administration wanted to “downgrade the press as a player within the executive branch' },
];
