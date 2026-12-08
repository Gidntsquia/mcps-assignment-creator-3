---
name: mcps-assignment
description: Make an MCPS middle school science assignment (grade 6, 7 or 8 worksheet, lab, quiz or CER task) from a short teacher request, with plain wording checked for AI prose. Writes a printable student sheet, a teacher answer key and rubric, and Word files.
argument-hint: grade 7 lab on cell membranes
allowed-tools: Bash(bash scripts/generate.sh:*), Bash(scripts/generate.sh:*), Bash(node scripts/render.mjs:*), Read
---

# /mcps-assignment

The teacher's request is: `$ARGUMENTS`

1. Pick an output folder under `out/` named from the request in a few lowercase words joined by dashes, for
   example `out/grade-7-lab-cell-membranes`.
2. From the top of this project, run:

   ```sh
   bash scripts/generate.sh "$ARGUMENTS" out/<folder>
   ```

   It can take a minute or two. Do not write or change any assignment text yourself; the script does the writing,
   checks every field against the MCPS caps and the AI-tells list, runs the `ai-prose-checker` critic, and
   rewrites flagged fields, at most 3 rounds.
3. Report the result in plain words:
   - On success the script prints one line starting `wrote` with five files. List them: `assignment.html` and
     `assignment.docx` (student sheet), `answer-key.html` and `answer-key.docx` (answer key, rubric and the
     grading category, time, unit and standard box), and `assignment.json` (the fields). Say that opening the
     HTML in a browser and using Print makes the PDF, and that the `.docx` opens in Google Docs.
   - On a line starting `failed:` or `error:`, show that line and the list under it exactly as printed. No files
     were written. Do not try to write the assignment another way.
4. If the request gives no grade (6, 7 or 8) or no type, the script picks a default or stops with an error; pass
   the error on and ask the teacher for the missing part.

To change an assignment by hand: edit `out/<folder>/assignment.json`, then run
`node scripts/render.mjs out/<folder>/assignment.json out/<folder>` to remake the pages.
