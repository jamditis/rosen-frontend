// Reviewed relationship batch for newspaper clips with no relationships.
// Skipped for lack of a stated relationship: CLIP-00020 (Rosen only "did not return calls"),
// CLIP-00022 ("the Rosen" is ambiguous and no relationship is stated), CLIP-00025 ("media critic"
// names no institution or work), CLIP-00026 (a Rosen quote naming no entity), CLIP-00029 (OCR
// fragment; "University journalism professor" names no institution), CLIP-00034 (OCR-garbled panel
// summary that does not mention Rosen), CLIP-00041 (truncated fragment; nothing stated about Rosen).
// CLIP-00024 keeps only its NYU row: its OCR splices sentences, so "has written extensively about
// Whitewater and the Bosnia situation" may not be Rosen. CLIP-00036's "Fox's decision" is Fox News
// declining to air the January 6 hearings in June 2022, so it links O0014 Fox News.
export const DATE = '2026-12-01';

const TIKKUN = { name: 'Tikkun', type: 'Organization', description: 'Magazine' };
const ROGER_TATARIAN = { name: 'Roger Tatarian', type: 'Person', description: 'Professor of journalism, California State University, Fresno' };
const CSU_FRESNO = { name: 'California State University, Fresno', type: 'Organization', description: 'University' };

export const ROWS = [
  // CLIP-00021 (OCR-garbled; only the grant claim is asserted)
  { record: 'CLIP-00021', source: 'O0098', type: 'Supports', target: 'O1557', snippet: 'receive two-year grants from the Knight Foundation to start Spot.Us labs' },

  // CLIP-00024
  { record: 'CLIP-00024', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University journalism professor Jay Rosen' },

  // CLIP-00027
  { record: 'CLIP-00027', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University journalism professor Jay Rosen' },
  { record: 'CLIP-00027', source: 'P0005', type: 'Criticizes', target: 'P0601', snippet: 'Downie invests too much in his professional identity and too little in his standing as a citizen.' },

  // CLIP-00028
  { record: 'CLIP-00028', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'professor Jay Rosen of New York University' },
  { record: 'CLIP-00028', source: 'P0005', type: 'Discusses', target: 'P0117', snippet: 'has identified what he thinks is wrong with Bill Clinton\'s presidency: It\'s the media, stupid.' },
  { record: 'CLIP-00028', source: 'P0005', type: 'Published In', target: TIKKUN, snippet: 'Rosen writes in the July issue of Tikkun.' },

  // CLIP-00030
  { record: 'CLIP-00030', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University professor Jay Rosen' },
  { record: 'CLIP-00030', source: 'P0005', type: 'Supports', target: 'C0047', snippet: '\'public journalism\' movement - New York University professor Jay Rosen is its evangelist' },

  // CLIP-00031
  { record: 'CLIP-00031', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University journalism professor Jay Rosen' },

  // CLIP-00032
  { record: 'CLIP-00032', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University journalism professor Jay Rosen' },
  { record: 'CLIP-00032', source: 'P0005', type: 'Supports', target: 'C0062', snippet: 'Jay Rosen is a leader of the civic journalism movement' },

  // CLIP-00035
  { record: 'CLIP-00035', source: 'P0005', type: 'Discusses', target: 'C0047', snippet: 'some newspapers are turning to \'public journalism\', which draws people in and asks them what\'s worth doing, says Rosen.' },

  // CLIP-00036
  { record: 'CLIP-00036', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'NYU journalism professor Jay Rosen' },
  { record: 'CLIP-00036', source: 'P0005', type: 'Criticizes', target: 'O0014', snippet: 'Jay Rosen sarcastically described, in reference to Fox\'s appalling decision, as the public\'s right not to know.' },

  // CLIP-00038
  { record: 'CLIP-00038', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'New York University journalism professor Jay Rosen' },
  { record: 'CLIP-00038', source: 'P0005', type: 'Criticizes', target: 'O1359', snippet: 'chastising the White House press corps' },

  // CLIP-00039
  { record: 'CLIP-00039', source: ROGER_TATARIAN, type: 'Affiliated With', target: CSU_FRESNO, snippet: 'Roger Tatarian, professor of journalism at California State University, Fresno' },
  { record: 'CLIP-00039', source: ROGER_TATARIAN, type: 'Criticizes', target: 'C0047', snippet: 'Public journalism is simply the repackaging of advocacy journalism that always has been with us, said Roger Tatarian' },

  // CLIP-00040
  { record: 'CLIP-00040', source: 'P0005', type: 'Affiliated With', target: 'O1313', snippet: 'Jay Rosen of The New York University Journalism program' },

  // CLIP-00042
  { record: 'CLIP-00042', source: 'P0005', type: 'Published In', target: 'O0807', snippet: 'In a piece published for the Nieman Foundation, Jay Rosen' },
];
