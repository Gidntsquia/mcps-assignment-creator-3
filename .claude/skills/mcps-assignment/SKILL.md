---
name: mcps-assignment
description: Make an MCPS middle school science assignment (worksheet, lab, quiz or CER task, grades 6 to 8) from a short request such as "grade 7 lab on cell membranes". Writes a printable student sheet, a teacher answer key and rubric, and Word files.
argument-hint: grade 7 lab on cell membranes
allowed-tools: Bash(bash scripts/generate.sh:*), Bash(scripts/generate.sh:*), Bash(node scripts/render.mjs:*), Read
---

# MCPS assignment creator

The teacher's request is: `$ARGUMENTS`

1. Pick an output folder under `out/` named from the request, in lowercase words joined by dashes, such as
   `out/grade-7-lab-cell-membranes`.
2. From the top of this project, run the driver with the request exactly as the teacher typed it:

   ```sh
   bash scripts/generate.sh "$ARGUMENTS" out/<folder>
   ```

   It can take a few minutes. Do not write or change the assignment yourself: the script asks the AI for the
   fields, checks them against the MCPS caps and the AI-tells list, runs the `ai-prose-checker` agent's review,
   and sends flagged fields back for a rewrite, up to 3 rounds.
3. Report the result in a few plain lines:
   - On success (exit 0) the script prints one line naming the five files. Tell the teacher the paths:
     `assignment.html` (student sheet; open it in a browser and use Print to save a PDF), `assignment.docx`
     (upload to Google Drive and open with Google Docs), `answer-key.html` and `answer-key.docx` (answer key,
     rubric and the grading category, estimated time, unit and standard), and `assignment.json` (the fields).
     Give the unit and standard from the progress lines.
   - On failure the script prints a line starting with `failed:`. Show that line and the list under it as they
     are, and say that no files were written. Do not try to write the assignment some other way.
4. To change an assignment, the teacher can edit `assignment.json` (or the .docx) and re-render with
   `node scripts/render.mjs out/<folder>/assignment.json out/<folder>`. Offer this; do not edit unless asked.

If the request does not name a grade from 6 to 8, the script says so; pass that on and ask for the grade.
