// Reviewed relationship batch for newspaper clips with no relationships.
// Skipped for lack of a stated relationship: CLIP-00043 (OCR fragment; "McMurry Journalism" is garbled
// and the "public journalism" sentence names no person), CLIP-00044 ("University Professor" names no
// institution), CLIP-00047 (OCR-garbled; nothing stated about Rosen or Bizstone that holds together),
// CLIP-00048 (OCR-garbled; does not mention Rosen), CLIP-00049 ("Roers" is likely OCR for Rosen but
// too shaky to assert), CLIP-00058 ("Journalism Professor Jay Rosen said" names no institution and the
// spliced quote cannot be attributed).
// CLIP-00050 keeps only the NYU and Kurtz rows: "Chair in Media Ethics and Press Policy" is spliced
// from another person's title. CLIP-00054 keeps only its affiliation row (the text says "journalism
// department", so O1476): its First Amendment quote is OCR-garbled. CLIP-00057 says "journalism
// faculty", not department, so it links O1313. CLIP-00059 skips "Thomas Rosensteil" (a misspelled
// column reference, not a stated relationship). CLIP-00062 keeps only Kurtz's affiliation: the Rosen
// sentence is spliced. The Project on Public Life and the Press is O1616, as in earlier batches.
export const DATE = '2026-12-01';

const TONY_BROWNS_JOURNAL = { name: 'Tony Brown\'s Journal', type: 'Work', description: 'Television program' };

export const ROWS = [
  // CLIP-00045
  { record: 'CLIP-00045', source: 'P0005', type: 'Affiliated With', target: 'O1616', snippet: 'Professor Jay Rosen, director of the Project on Public Life and the Press at New York University' },
  { record: 'CLIP-00045', source: 'P0005', type: 'Originated By', target: 'C0047', snippet: 'coined the term \'public journalism\'' },

  // CLIP-00050
  { record: 'CLIP-00050', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University professor Jay Rosen' },
  { record: 'CLIP-00050', source: 'P0068', type: 'Affiliated With', target: 'O0023', snippet: 'Washington Post Media Writer Howard Kurtz' },

  // CLIP-00051
  { record: 'CLIP-00051', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'professor Jay Rosen from NYU' },
  { record: 'CLIP-00051', source: 'P0005', type: 'Discusses', target: 'C0047', snippet: 'professor Jay Rosen from NYU who specializes in Public Journalism' },

  // CLIP-00052
  { record: 'CLIP-00052', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University journalism professor Jay Rosen' },

  // CLIP-00053
  { record: 'CLIP-00053', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University professor Jay Rosen' },

  // CLIP-00054
  { record: 'CLIP-00054', source: 'P0005', type: 'Affiliated With', target: 'O1476', snippet: 'professor Jay Rosen, a New York University journalism department official' },

  // CLIP-00055
  { record: 'CLIP-00055', source: 'P0005', type: 'Affiliated With', target: 'O1616', snippet: 'Jay Rosen, director of the Project on Public Life and the Press' },
  { record: 'CLIP-00055', source: 'P0005', type: 'Discusses', target: 'C0291', snippet: 'frustration over politics and anger at political and media leadership are causing many people to opt out of public life' },

  // CLIP-00056
  { record: 'CLIP-00056', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University Professor Jay Rosen' },

  // CLIP-00057
  { record: 'CLIP-00057', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'Jay Rosen of the New York University journalism faculty' },

  // CLIP-00059
  { record: 'CLIP-00059', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University communications professor Jay Rosen' },
  { record: 'CLIP-00059', source: 'P0005', type: 'Discusses', target: 'C0050', snippet: 'Jay Rosen tells us that \'The real purpose of objectivity is to frame problems in ways that enable society to talk about them.\'' },

  // CLIP-00060
  { record: 'CLIP-00060', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'Professor of New York University and author, Jay Rosen' },
  { record: 'CLIP-00060', source: 'P0005', type: 'Published In', target: 'O0108', snippet: 'Jay Rosen, writes in a paper for the Kettering Foundation' },

  // CLIP-00062
  { record: 'CLIP-00062', source: 'P0068', type: 'Affiliated With', target: 'O0023', snippet: 'Howard Kurtz, the media critic of The Washington Post' },

  // CLIP-00063
  { record: 'CLIP-00063', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'NYU journalism professor Jay Rosen' },
  { record: 'CLIP-00063', source: TONY_BROWNS_JOURNAL, type: 'Mentions', target: 'P0005', snippet: 'Tony Brown’s Journal (11 a.m., Ch. 13) — Scheduled topics: the portrayal of blacks on TV and black viewing habits. Guest: NYU journalism professor Jay Rosen.' },

  // CLIP-00065
  { record: 'CLIP-00065', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University professor Jay Rosen' },
];
