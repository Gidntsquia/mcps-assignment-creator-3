# MCPS assignment creator

A Claude Code skill, `/mcps-assignment`, that writes middle school science assignments (grades 6 to 8) for
Montgomery County Public Schools: worksheets, lab investigations, quizzes and CER (claim, evidence, reasoning)
tasks. The AI fills short fields only, and every field is checked for AI-sounding wording before anything is
written.

## Use it

In Claude Code, from the top of this project:

```
/mcps-assignment grade 7 lab on cell membranes
```

Or run the driver directly:

```sh
bash scripts/generate.sh "grade 6 worksheet on the water cycle" out/water-cycle
```

The request names the grade (6, 7 or 8), the type (worksheet or practice, lab, quiz or test, CER) and the topic.
The script matches the topic to an MCPS unit in `data/curriculum.json`, asks the AI for the assignment fields,
checks them, and writes five files into the folder: `assignment.json`, `assignment.html`, `assignment.docx`,
`answer-key.html` and `answer-key.docx`. It prints one line naming them. A run takes about 15 to 60 seconds.

How a run works:

1. Work out grade, unit, NGSS codes and type from the request.
2. Ask the AI for the assignment as JSON fields only. The prompt holds the full AI-tells list, the word caps and
   a hand-written example of the same type in a teacher's plain voice.
3. Run the validator (`scripts/validate.mjs`) and the word-list flagger (`scripts/flag.mjs`).
4. Run the critic (`.claude/agents/ai-prose-checker.md`), which lists every AI-sounding phrase by field.
5. If anything is flagged, send only the flagged fields and the findings back to the AI for a rewrite, then go
   to step 3. At most 3 rounds.

If something is still flagged after round 3, no files are written and the script prints
`failed: AI prose remained after 3 rounds` with each field and tell still flagged, and exits 1. The first-draft
prompt is strict so a clean round 1 is the normal case.

## What is here

| Path | What it is |
| --- | --- |
| `schema/assignment.schema.json` | The one schema for an assignment. The validator checks against it; the first-draft prompt and the renderer use its caps and field names. It also holds the word caps. |
| `data/mcps-policy.json` | MCPS grading and homework rules, each with the MCPS page it came from and the date it was read. |
| `data/curriculum.json` | MCPS middle school science units for grades 6, 7 and 8, with topics and NGSS codes. |
| `data/ai-tells.json` | 68 AI-prose tells (words, phrases, openers, closers, em dashes, emoji, rule-of-three padding), each with a regex, the reason it reads as AI, a plain fix and an example. |
| `fixtures/*.json` | One clean assignment of each type, written by hand. |
| `scripts/validate.mjs` | Checks an assignment against the schema, the word caps and the curriculum. |
| `scripts/flag.mjs` | Finds every AI tell in an assignment. |
| `scripts/render.mjs` | Writes the student sheet and the teacher page, each as HTML and as a Word file, from an assignment JSON. No AI call. |
| `lib/template.mjs` | All fixed wording on the pages (headings, directions, the name/date/period line, box labels). A test runs it through the flagger. |
| `scripts/generate.sh` | The driver (runs `scripts/generate.mjs`): request to checked assignment, with the 3-round rewrite loop. |
| `.claude/skills/mcps-assignment/SKILL.md` | The `/mcps-assignment` skill. It runs `scripts/generate.sh` and reports the files or the error. |
| `.claude/agents/ai-prose-checker.md` | The critic: what AI prose is, its tells, and how to report every instance. The driver uses it as the critic's instructions. |
| `lib/request.mjs`, `lib/prompts.mjs`, `lib/ai.mjs` | Request parsing, the prompts, and the one AI adapter. |
| `lib/pages.mjs`, `lib/html.mjs`, `lib/docx.mjs`, `lib/zip.mjs` | The page layout, its HTML and Word output, and a small zip writer for .docx (no npm packages). |

## Install and run

Needs Node 24 and, for live runs, Claude Code (the `claude` command) signed in to a Claude subscription. There
are no npm dependencies.

```sh
git clone https://github.com/Gidntsquia/mcps-assignment-creator-3.git
cd mcps-assignment-creator-3
```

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

Every AI call goes through one adapter, `lib/ai.mjs`. The default runs `claude -p`, which uses your Claude
subscription; no API key is used anywhere. Set `MCPS_CLAUDE_MODEL` to pick a model (for example `sonnet`).

**Gemini:** MCPS gives staff Gemini, so the end product will use it. The adapter has a marked place for it
(`runGemini` in `lib/ai.mjs`, chosen with `MCPS_AI_PROVIDER=gemini`); it is not built yet and stops with a
clear error. It should run the Gemini command-line tool on the teacher's own sign-in, with the same inputs
(instructions and prompt) and output (the model's text).

For tests, two variables replace the AI, so `npm test` makes no AI call and needs no network:

- `MCPS_GENERATE_CMD`: a shell command that replaces every writing call (first draft and rewrites). It gets the
  prompt on stdin and prints assignment JSON.
- `MCPS_CRITIC_CMD`: a shell command that replaces the critic. It prints a JSON array of findings; `[]` is clean.

```sh
MCPS_GENERATE_CMD='cat fixtures/lab.json' MCPS_CRITIC_CMD='echo []' bash scripts/generate.sh "grade 7 lab on cell membranes" out/ok
```
