# MCPS assignment creator

A Claude Code skill, `/mcps-assignment`, that writes middle school science assignments (grades 6 to 8) for
Montgomery County Public Schools: worksheets, lab investigations, quizzes and CER (claim, evidence, reasoning)
tasks. The AI fills short fields only, and every field is checked for AI-sounding wording before anything is
written.

**Status: phase 1 of 3.** The data, the schema, the hand-written example assignments and the two checkers are
built. The renderer (HTML and Word files), the driver script and the skill itself come in the next phases.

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

## Install and run

Needs Node 24. There are no npm dependencies.

```sh
npm test                                   # all tests; no AI call, no network
node scripts/validate.mjs fixtures/lab.json
node scripts/flag.mjs fixtures/lab.json
```

Both scripts exit 0 when the file is clean. Otherwise they print one line per problem, starting with the field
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
