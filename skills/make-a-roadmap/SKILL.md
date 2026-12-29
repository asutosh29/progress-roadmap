---
name: make-a-roadmap
description: Use when someone wants a roadmap, tracker or study plan for a book, course, video series, playlist or syllabus in the Progress Roadmap plugin, or wants to add lessons, sections, priorities or PDFs to one they have (roadmap block, layout, edges, tiers).
---

# Make a roadmap

A roadmap is one note with a `roadmap` block and a list of linked lessons, plus one note per lesson. The lesson notes must exist: the first click on a status stores *Read* in the lesson's note.

## Steps

1. **Get the parts.** Take sections and lessons from the source, in its order. If it has no sections, group the lessons into three to eight.
2. **Match existing notes.** Search the vault for notes the person already has for these lessons. Link them and leave them as they are. If one has a `status` property other than `todo`, `read` or `done`, tell the person: clicking that lesson's status will replace it.
3. **Make a note for every other lesson**, in one folder with the roadmap note. For a video or web page, put its link there; the **Continue** button opens this note. For a PDF, set `pdf` and `pdf_page` as the README describes, after checking each lesson's opening page in the PDF itself.
4. **Write the roadmap note**, in this shape:

   ````markdown
   ```roadmap
   labels: [To do, Watched, Done]
   layout:
     - [Getting started]
     - [Chords, Rhythm]
   edges:
     - Getting started > Chords
     - Getting started > Rhythm
   ```

   ## Getting started

   - [x] [[1 Holding the guitar]]
   - [ ] [[2 Tuning - by ear|2 Tuning: by ear]]

   ## Chords
   ````

   - **Titles** stay exactly as in the source. File names cannot contain `: / \ ? * " < > |` on every computer, so change those in the file name only and show the real title after `|`.
   - **Layout:** each row holds what comes next; put sections side by side when they can be learned in parallel. Four in a row is the most that stays readable.
   - **Edges** show what a section builds on. Without any information about that, join each row to the next.
   - **Labels:** use the default for reading, and *Watched* or *Practised* where that fits better.
   - **Progress:** mark only the lessons the person named. Finished: tick the box, nothing else is needed. Read or watched but not finished: set `status: read` and `read: <today, YYYY-MM-DD>` in the lesson's note; this stays `read` whatever the labels say.
   - **Priorities** (`T1` to `T3`): add them when the source or the person says what matters most. Otherwise leave them out and offer.
5. **Check.** Run this from this repository. Every section should be there with all its lessons, and every lesson should have a note:

   ```bash
   node skills/make-a-roadmap/check.js "path/to/roadmap note.md" "path/to/vault"
   ```

## Reply

Where the roadmap note is; how many sections and lessons, and what is ticked; the progress you marked; which notes were theirs and left alone; any `status` that a click would replace; what you had to decide, such as the order or the edges; and that they should open the note and press **Continue**.
