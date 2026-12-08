# MCPS assignment creator

A Claude Code skill, `/mcps-assignment`, that writes middle school science assignments (grades 6 to 8) for
Montgomery County Public Schools: worksheets, lab investigations, quizzes and CER (claim, evidence, reasoning)
tasks. The AI fills short fields only, and every field is checked for AI-sounding wording before anything is
written.

**Status: phase 2 of 3.** The data, the schema, the hand-written example assignments, the two checkers and the
renderer (printable HTML and Word files) are built. The driver script and the skill itself come in phase 3.

## What is here

| Path | What it is |
| --- | --- |
| `schema/assignment.schema.json` | The one schema for an assignment. The validator checks against it; the first-draft prompt and the renderer will be built from it. It also holds the word caps. |
| `data/mcps-policy.json` | MCPS grading and homework rules, each with the MCPS page it came from and the date it was read. |
| `data/curriculum.json` | MCPS middle school science units for grades 6, 7 and 8, with topics and NGSS codes. |
| `data/ai-tells.json` | 68 AI-prose tells (words, phrases, openers, closers, em dashes, emoji, rule-of-three padding), each with a regex, the reason it reads as AI, a plain fix and an example. |
| `fixtures/*.json` | One clean assignment of each type, written by hand. |
| `scripts/validate.mjs` | Checks an assignment against the schema, the word caps and the curriculum. |
| `scripts/flag.mjs` | Finds every AI tell in an assignment. |
| `scripts/render.mjs` | Writes the student sheet and the teacher page, each as HTML and as a Word file, from an assignment JSON. No AI call. |
| `lib/template.mjs` | All fixed wording on the pages (headings, directions, the name/date/period line, box labels). A test runs it through the flagger. |
| `lib/pages.mjs`, `lib/html.mjs`, `lib/docx.mjs`, `lib/zip.mjs` | The page layout, its HTML and Word output, and a small zip writer for .docx (no npm packages). |

## Install and run

Needs Node 24. There are no npm dependencies.

```sh
npm test                                   # all tests; no AI call, no network
node scripts/validate.mjs fixtures/lab.json
node scripts/flag.mjs fixtures/lab.json
```

```sh
node scripts/render.mjs fixtures/lab.json out/lab
```

This writes four files into `out/lab`:

- `assignment.html` and `assignment.docx`: the student sheet. Title, a name/date/period line, the items and room
  to write. No points, due date or question count.
- `answer-key.html` and `answer-key.docx`: the teacher page. A box with the grading category (from the MCPS
  grading rules), estimated time in minutes, unit, NGSS standard and grade; then the answer key; then the rubric
  for labs, quizzes and CER tasks.

Open the HTML in a browser and use Print to get a PDF; the pages are black on white at letter size. Upload the
`.docx` to Google Drive and open it with Google Docs to edit there. To change an assignment, edit the JSON and run
`render.mjs` again. A file that is missing fields is refused; a hand edit that goes over a word cap only prints a
warning, so a teacher can still print it.

The validator and flagger exit 0 when the file is clean. Otherwise they print one line per problem, starting with the field
path (for example `items[2].prompt: has 51 words; a question or prompt may have at most 45`), and exit 1.

## Word caps on AI-written fields

Question or prompt 45 words; answer choice 20; lab step 30; rubric cell 25; answer-key entry 40; lab or CER
scenario 40; title 12. No field may have more than 3 sentences, and a title is one sentence.

The student sheet never carries points, a due date or a question count; the teacher gives those in Canvas or
aloud. The schema rejects those fields.

## MCPS policy data

Every rule in `data/mcps-policy.json` was read on a montgomeryschoolsmd.org page: Regulation IKA-RA (the 2025-26
revisions one-pager and FAQ, and the 2026-27 family flyer) and Regulation IKB-RA (Homework Procedures). IKB-RA
sets no number of minutes for homework, so the file records no minute limit. Assignment types map to the two MCPS
grading categories: worksheets to Practice/Preparation; labs, quizzes and CER tasks to All Tasks.

## AI provider

The skill will call the AI through one adapter. The default is `claude -p`, which uses your Claude subscription;
no API key is used anywhere. MCPS gives staff Gemini, so a Gemini adapter will have a documented place in the
driver, but it is not built.
