// Fixed wording for the printed pages. Nothing here is written by the AI.
// A test runs every string below through the AI-tells flagger, so keep it plain.

export const T = {
  name: 'Name',
  date: 'Date',
  period: 'Period',
  answerKey: 'Answer Key',
  teacherInfo: 'Teacher information',
  box: {
    category: 'Grading category:',
    time: 'Estimated time:',
    minutes: 'minutes',
    unit: 'Unit:',
    standard: 'Standard:',
    grade: 'Grade:',
    overLimit: 'This is longer than the MCPS homework limit of',
    categoryNote: 'Category from MCPS grading rules:',
  },
  directions: {
    worksheet: 'Directions: Answer each question. For multiple choice, circle the letter of the best answer. Write the other answers on the lines.',
    quiz: 'Directions: Work on your own. For multiple choice, circle the letter of the best answer. Write the other answers on the lines.',
    lab: 'Directions: Read the question and the safety rules before you start. Follow the procedure, record your data in the table, then answer the analysis questions.',
    cer: 'Directions: Read the background and the data. Answer the question with a claim, evidence from the data, and reasoning that uses science ideas.',
  },
  labels: {
    background: 'Background',
    questions: 'Questions',
    question: 'Question',
    materials: 'Materials',
    safety: 'Safety',
    procedure: 'Procedure',
    data: 'Data',
    dataTable: 'Data Table',
    analysis: 'Analysis Questions',
    claim: 'Claim',
    evidence: 'Evidence',
    reasoning: 'Reasoning',
    claimHint: 'Write one sentence that answers the question.',
    evidenceHint: 'Give data from the table that supports your claim.',
    reasoningHint: 'Explain why your evidence supports your claim. Use a science idea.',
    answers: 'Answers',
    analysisAnswers: 'Analysis Question Answers',
    sampleCer: 'Sample Response',
    sampleClaim: 'Sample claim',
    sampleEvidence: 'Sample evidence',
    sampleReasoning: 'Sample reasoning',
    rubric: 'Rubric',
  },
  rubricHead: ['Criterion', 'Meets', 'Partly meets', 'Not yet'],
  correct: 'Correct answer',
};

// Every fixed string, flattened, for the flagger test.
export function allTemplateText() {
  const out = [];
  (function walk(v) {
    if (typeof v === 'string') out.push(v);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  })(T);
  return out;
}
