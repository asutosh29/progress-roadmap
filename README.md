# Progress Roadmap

An Obsidian plugin that turns a checklist of linked notes into a roadmap: sections joined by lines, progress bars, and a **Continue** button that opens the next thing to study. It works for a book, an online course, a syllabus or anything else you learn in steps.

![A roadmap for a cooking course with four sections and their progress](docs/screenshot.png)

- **Your notes hold the progress.** The roadmap is drawn from headings and checkboxes in an ordinary note, so nothing is locked inside the plugin.
- **Continue where you stopped.** One click opens the next lesson's note, with its PDF beside it on the page you last read.
- **Know what matters.** Mark lessons as *Deep*, *Read once* or *Skim*, and switch to a view that goes through them by priority.

![Demo: Continue opens the next lesson with its PDF, marking it Read and then Done fills the progress, and By priority changes the order](docs/demo.gif)

## Install

You need Obsidian 1.8.7 or newer.

**With an AI agent:** open this folder in your agent (Claude Code, Codex, Cursor and so on) and paste:

> Read AGENTS.md, set this plugin up in my Obsidian vault, then walk me through it.

**By hand:**

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/asutosh29/progress-roadmap/releases/latest), and put them in `<your vault>/.obsidian/plugins/progress-roadmap/`. Create the folder if needed. `.obsidian` is hidden, so your file manager may need to show hidden files.
2. In Obsidian, open **Settings → Community plugins**. If you see **Exit Restricted mode**, press it.
3. Press the refresh button next to **Installed plugins**, then switch on **Progress Roadmap**.

To try it safely, copy the `example` folder into your vault and open `Home cooking`.

To update, replace the same three files and switch the plugin off and on.

## Make a roadmap

In any note, add a `roadmap` block, then headings with linked checkboxes under them:

````markdown
```roadmap
```

## Basics

- [ ] [[Knife skills]]
- [ ] [[Salt and seasoning]]

## Heat

- [ ] [[Boiling and simmering]]
````

That is enough. Each heading becomes a section, and each checkbox that links to a note becomes a lesson. The order in the note is the order **Continue** follows. A lesson's note can be created later: the first time you open the lesson, the plugin asks which PDF it is in and where it starts, and makes the note next to this one. Text after the link, such as a video address, is ignored.

Or let your AI agent do it: "make a roadmap for my guitar course, the syllabus is in `guitar.txt`". It follows [skills/make-a-roadmap](skills/make-a-roadmap/SKILL.md).

File names cannot contain `:` or `/`. To show such a title, put it after a `|`: `[[Counting - 4-4 time|Counting: 4/4 time]]`.

### Progress

| Stage | Stored as | How to set it |
|---|---|---|
| To do | An empty box | |
| Read | `status: read` in the lesson's note, with the date in `read` | Click the status |
| Done | A ticked box in the roadmap's note | Click the status again, or tick the box |

Clicking **Done** opens a menu to go back. The gap between Read and Done is on purpose: count a lesson as done when you can explain it without looking. *To revise* counts the lessons in between.

### Settings in the block

All are optional:

```yaml
layout:                       # which sections share a row; without it, three per row
  - [Basics]
  - [Heat, Flavour]
edges:                        # lines between sections
  - Basics > Heat
  - Basics > Flavour
labels: [To do, Watched, Done]  # names of the three stages
pdf: my-book.pdf              # one PDF for all lessons
first-pass: [4, 6]            # lessons to include in pass 1 whatever their priority
tags: purple                  # colour of the priority labels: blue, purple, orange, cyan, pink…
streak: true                  # show how many days in a row you read something
```

Section names must match the headings, without a leading number: `### 1. Basics` is `Basics`. With a `layout`, sections that are not in it are left out. `first-pass` uses the number a lesson's title starts with.

### Priorities

Add a priority after the link, with a hint if you like:

```markdown
- [ ] [[Knife skills]] (T1)
- [ ] [[Boiling and simmering]] (T2; pasta, rice, eggs)
- [ ] [[Tools you need]] (T3)
```

**T1** is *Deep*, **T2** is *Read once* and **T3** is *Skim*. **By priority** then lists all Deep lessons first, then the others.

### PDFs

The first time you open a lesson that has no note yet, a small window asks for its PDF and first page, and writes them into the new note. For a note you already have, add them to its properties:

```yaml
---
pdf: "[[my-book.pdf]]"
pdf_page: 46
---
```

`pdf_page` counts pages in the PDF, not the numbers printed on them. If Obsidian's page box shows `1 (3 of 400)`, it is the 3. A lesson ends where the next one in the same PDF starts, or at `pdf_page_end` if you set one. You can leave out `pdf` if the block has it.

The page you stopped on is remembered on that computer only, until you mark the lesson as Read.

## Together with Highlight to Note

**Highlight to Note** is a separate plugin that saves PDF highlights and puts their quotes into your notes. It reads the same `pdf` and `pdf_page` properties, so once a book is connected for one plugin, it works in both. Neither needs the other.

## If something is wrong

| Problem | Try |
|---|---|
| The plugin is not in the list | Check that the three files are directly inside `.obsidian/plugins/progress-roadmap/`, then press refresh |
| "no linked checkboxes under a heading called …" | The name in `layout` must match a heading, and that heading needs lines like `- [ ] [[Some note]]` |
| "cannot draw the edge …" | Both names in the edge must be sections in the roadmap, written as `A > B` |
| Clicking a status asks you to create the note | *Read* is stored in the lesson's note, so the note has to exist |
| A lesson is missing, or "checkboxes are left out" | Only checkboxes with a `[[link]]` count, not plain text or web links |
| The PDF opens on the wrong page | Compare `pdf_page` with the page box in Obsidian |

The plugin uses the properties `status` and `read` in lesson notes. If your notes already use `status` for something else, clicking a status in the roadmap replaces it.

Tested on Linux with Obsidian 1.16.2. Mac, Windows and phones should work but have not been tested yet.

## Remove the plugin

Switch it off, or uninstall it, in **Settings → Community plugins**. Your notes stay as they are; the block just shows as text.

## Development

There is no build step: `main.js` is the source. Run the unit tests with `node --test`. See [AGENTS.md](AGENTS.md) for how the code is laid out.

[MIT licence](LICENSE)
