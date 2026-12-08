# MCPS assignment creator

A Claude Code skill, `/mcps-assignment`, that writes middle school science assignments (grades 6 to 8) for
Montgomery County Public Schools: worksheets, lab investigations, quizzes and CER (claim, evidence, reasoning)
tasks. You type a short request; it writes a printable student sheet, a Word file for Google Docs, and a teacher
page with the answer key and rubric.

The AI fills short fields only. Every field is checked for AI-sounding wording by a word list and by a strict critic
agent before anything is written, because students spot AI prose by eye and it puts them off the work.

## Install

1. Install [Node 24](https://nodejs.org/) and [Claude Code](https://docs.claude.com/en/docs/claude-code), and sign
   in once by running `claude`. The skill uses your Claude subscription through `claude -p`. No API key is used
   anywhere.
2. Clone this repo and open Claude Code at the top of it:

   ```sh
   git clone https://github.com/Gidntsquia/mcps-assignment-creator-3.git
   cd mcps-assignment-creator-3
   npm test        # optional: all tests, no AI call, no network
   claude
   ```

There are no npm dependencies.

## Make an assignment

In Claude Code:

```
/mcps-assignment grade 7 lab on cell membranes
/mcps-assignment grade 6 worksheet on the water cycle
/mcps-assignment grade 8 CER on why the Moon has phases
/mcps-assignment 7th grade quiz on natural selection
```

Or run the driver yourself from the top of the project:

```sh
bash scripts/generate.sh "grade 7 lab on cell membranes" out/cell-lab
```

It prints one line naming the five files it wrote:

- `assignment.json`: the fields the AI wrote. Edit it by hand and re-render (below).
- `assignment.html`, `assignment.docx`: the student sheet. Title, a name/date/period line, the items and room to
  write. No points, due date or question count; the teacher gives those in Canvas or aloud.
- `answer-key.html`, `answer-key.docx`: the teacher page. A box with the grading category (from the MCPS grading
  rules), estimated time in minutes, unit and NGSS standard; then the answer key; then the rubric for labs,
  quizzes and CER tasks.

Open the HTML in a browser and use Print to get a PDF; the pages are black on white at letter size and each page
starts on a new sheet. Upload the `.docx` to Google Drive and open it with Google Docs to edit there.

To change an assignment, edit `assignment.json` and run:

```sh
node scripts/render.mjs out/cell-lab/assignment.json out/cell-lab
```

## How the driver works

`scripts/generate.sh "<request>" <outdir>` (code in `lib/generate.mjs`):

1. Reads grade, type, MCPS unit and NGSS code from the request, using `data/curriculum.json` and `data/ngss.json`
   (`lib/request.mjs`). A grade outside 6 to 8, or a topic no MCPS unit covers, is refused before any AI call.
2. Asks the AI for the assignment as JSON fields only. The prompt carries the whole tells list, the word caps,
   plain-versus-AI wording examples and a hand-written fixture of the same type, so a clean first round is the
   normal case.
3. Runs the validator (`scripts/validate.mjs`) and the word-list flagger (`scripts/flag.mjs`).
4. Runs the critic agent, `.claude/agents/ai-prose-checker.md`, which lists every AI-prose instance as field,
   quoted words and tell. No finding is dropped: one whose quote is not in the field still goes back for a
   rewrite, and one that names no real field sends the whole assignment back.
5. If anything is flagged, sends only the flagged fields and their findings back to the AI for a rewrite, then
   returns to step 3.

At most 3 rounds. If AI prose is still flagged after round 3, it writes no files, prints
`failed: AI prose remained after 3 rounds` and the list of fields and tells still flagged, and exits 1.

Progress lines (`round 1: writing the first draft`, ...) go to stderr. Set `MCPS_CLAUDE_MODEL` to pick a Claude
model; otherwise your `claude` default is used.

### Test variables

Two environment variables replace the AI, so `npm test` runs with no AI call:

- `MCPS_GENERATE_CMD`: replaces every writing call (first draft and rewrites). Gets the prompt on stdin, prints
  assignment JSON (or `{"fields": {...}}` for a rewrite) on stdout.
- `MCPS_CRITIC_CMD`: replaces the critic. Prints a JSON array of findings; `[]` means clean.

```sh
MCPS_GENERATE_CMD='cat fixtures/lab.json' MCPS_CRITIC_CMD='echo []' bash scripts/generate.sh "grade 7 lab on cell membranes" out/ok
```

## AI provider and the Gemini note

Every AI call goes through one adapter, `aiCommand()` in `lib/generate.mjs`. The default is `claude -p` on your
Claude subscription. MCPS gives staff Gemini, so the end product will run on Gemini: the adapter has a marked place
for it under `MCPS_AI=gemini` (prompt on stdin, answer on stdout). It is not built; `MCPS_AI=gemini` stops with
a message saying so.

## What is here

| Path | What it is |
| --- | --- |
| `.claude/skills/mcps-assignment/SKILL.md` | The skill. Runs `scripts/generate.sh` with the request and reports the files or the error. |
| `.claude/agents/ai-prose-checker.md` | The critic agent: what AI prose is, its tells, and the findings format. |
| `scripts/generate.sh`, `lib/generate.mjs`, `lib/request.mjs` | The driver, the AI adapter and the request reader. |
| `schema/assignment.schema.json` | The one schema for an assignment, with the word caps. |
| `data/mcps-policy.json` | MCPS grading and homework rules, each with the MCPS page it came from and the date it was read. |
| `data/curriculum.json` | MCPS middle school science units for grades 6, 7 and 8, with topics and NGSS codes. |
| `data/ngss.json` | Short summaries of the NGSS codes, used to pick the standard that fits the topic. |
| `data/ai-tells.json` | AI-prose tells (words, openers, closers, em dashes, emoji, rule-of-three padding), each with a regex, the reason, a plain fix and an example. |
| `fixtures/*.json` | One clean assignment of each type, written by hand. |
| `scripts/validate.mjs`, `scripts/flag.mjs` | Schema and caps check; word-list flagger. |
| `scripts/render.mjs`, `lib/template.mjs`, `lib/pages.mjs`, `lib/html.mjs`, `lib/docx.mjs` | The renderer and all fixed page wording. |

## Word caps on AI-written fields

Question or prompt 45 words; answer choice 20; lab step 30; rubric cell 25; answer-key entry 40; lab or CER
scenario 40; title 12. No field may have more than 3 sentences, and a title is one sentence.

## MCPS policy data

Every rule in `data/mcps-policy.json` was read on a montgomeryschoolsmd.org page: Regulation IKA-RA (the 2025-26
revisions one-pager and FAQ, and the 2026-27 family flyer) and Regulation IKB-RA (Homework Procedures). IKB-RA
sets no number of minutes for homework, so the file records no minute limit. Assignment types map to the two MCPS
grading categories: worksheets to Practice/Preparation; labs, quizzes and CER tasks to All Tasks.
