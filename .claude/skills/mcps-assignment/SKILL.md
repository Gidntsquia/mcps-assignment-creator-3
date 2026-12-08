---
name: mcps-assignment
description: Make an MCPS middle school science assignment (worksheet, lab, quiz or CER task, grades 6 to 8) from a short request such as "grade 7 lab on cell membranes". Writes a printable student sheet, a Word file, and an answer key with rubric.
argument-hint: grade 7 lab on cell membranes
allowed-tools: Bash(bash scripts/generate.sh:*), Bash(node scripts/render.mjs:*), Bash(node scripts/validate.mjs:*), Bash(node scripts/flag.mjs:*), Read
---

The teacher's request is: $ARGUMENTS

1. If the request is empty, ask for a grade (6, 7 or 8), a type (worksheet, lab, quiz or CER) and a topic, then stop.
2. Pick an output folder under `out/` named from the request, such as `out/grade-7-lab-cell-membranes`.
3. From the top of the project, run the driver with the request exactly as given, and let it finish (it can take a
   few minutes, since it writes, checks and may rewrite up to 3 rounds):

   ```sh
   bash scripts/generate.sh "$ARGUMENTS" out/<folder>
   ```

   Do not write or edit any assignment text yourself. The driver makes the AI calls, checks every field, and
   writes the files only when nothing is flagged.

4. Report the result in plain words:
   - Exit 0: list the five files it names (`assignment.json`, `assignment.html`, `assignment.docx`,
     `answer-key.html`, `answer-key.docx`). Say the HTML pages print to PDF from the browser's Print, the `.docx`
     files open in Google Docs, and the teacher can edit `assignment.json` and run
     `node scripts/render.mjs out/<folder>/assignment.json out/<folder>` to print the change.
   - Output starting with `failed: AI prose remained after 3 rounds`: no files were written. Show that line and the
     list of fields and tells under it as printed, and suggest running the request again.
   - Output starting with `error:` or `usage:`: show the line and say what to change in the request.
