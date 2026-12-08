# MCPS assignment creator

A Claude Code skill, `/mcps-assignment`, that writes middle school science assignments (grades 6 to 8) for
Montgomery County Public Schools: worksheets, lab investigations, quizzes and CER (claim, evidence, reasoning)
tasks. The AI fills short fields only, and every field is checked for AI-sounding wording before anything is
written.

## Use it

Open this folder in Claude Code and type:

```
/mcps-assignment grade 7 lab on cell membranes
```

Or run the driver yourself from the top of the project:

```sh
bash scripts/generate.sh "grade 6 worksheet on the water cycle" out/water-cycle
```

The request names a grade (6, 7 or 8), a type (worksheet, lab, quiz or CER) and a topic. The driver:

1. works out the grade, type, MCPS unit and NGSS code from the request and `data/curriculum.json`;
2. asks the AI for the assignment as JSON fields only (the prompt is built from the schema and carries the full
   AI-tells list and examples of plain teacher wording);
3. runs the validator (schema and word caps) and the word-list flagger;
4. runs the critic, the `ai-prose-checker` agent in `.claude/agents/`, which lists every AI-sounding phrase;
5. sends only the flagged fields and what was found in them back to the AI for a rewrite, and checks again.

At most 3 rounds. When the assignment is clean it writes `assignment.json`, `assignment.html`, `assignment.docx`,
`answer-key.html` and `answer-key.docx` into the output folder and prints one line naming them. If AI prose is
still flagged after round 3, it writes nothing, prints `failed: AI prose remained after 3 rounds` and the fields
and tells still flagged, and exits 1. A clean first round is the normal case.

## What is here

| Path | What it is |
| --- | --- |
| `.claude/skills/mcps-assignment/SKILL.md` | The `/mcps-assignment` skill. It runs `scripts/generate.sh` and reports the files or the error. |
| `.claude/agents/ai-prose-checker.md` | The critic agent: what AI prose is, its tells, and how to report every instance. |
| `scripts/generate.sh` | The driver (calls `scripts/generate.mjs` and `lib/generate.mjs`). |
| `lib/request.mjs`, `lib/prompt.mjs`, `lib/ai.mjs` | Request parsing, the prompts (built from the schema), and the one AI adapter. |
| `schema/assignment.schema.json` | The one schema for an assignment. The validator checks against it, the first-draft prompt lists its fields and caps, and the renderer reads the same field names. |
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

Needs Node 24 and, for live runs, Claude Code (the `claude` command) logged in with a Claude subscription.
There are no npm dependencies. Clone the repo, then open the folder in Claude Code; the skill and the agent load from
`.claude/`.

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

## AI provider and the Gemini note

Every AI call goes through one adapter in `lib/ai.mjs`. The default is `claude -p` (Claude Code's print mode),
which uses the Claude subscription of whoever is logged in to the `claude` command. No API key is used anywhere.
Set `MCPS_CLAUDE_MODEL` to pick a model.

MCPS gives staff Gemini, so the school version would use each teacher's own Gemini access. `lib/ai.mjs` has a
`geminiAdapter()` stub and `MCPS_AI=gemini` selects it; it is not built and says so. To build it, run a Gemini
command-line tool there the same way: prompt on stdin, reply text on stdout. Nothing else changes.

## Tests without the AI

`npm test` makes no AI call and needs no network. Two variables replace the AI in the driver:

- `MCPS_GENERATE_CMD`: a shell command used for every writing call (first draft and rewrites). It gets the prompt
  on stdin and prints assignment JSON.
- `MCPS_CRITIC_CMD`: a shell command used for the critic. It prints a JSON array of findings; `[]` means clean.

```sh
MCPS_GENERATE_CMD='cat fixtures/lab.json' MCPS_CRITIC_CMD='echo []' \
  bash scripts/generate.sh "grade 7 lab on cell membranes" out/ok
```
