# Progress Roadmap: guide for agents

An Obsidian plugin, in plain JavaScript with no build step. People who open this repo usually want one of four things: to set it up, to learn it, to turn something they are learning into a roadmap, or to change the code. [README.md](README.md) holds the full description of the block, properties and limits; read it first.

## Set it up

1. **Find the vault.** Ask which one if the person has not said. Obsidian lists its vaults in `obsidian.json`:
   - Linux: `~/.config/obsidian/` (Flatpak: `~/.var/app/md.obsidian.Obsidian/config/obsidian/`)
   - Mac: `~/Library/Application Support/obsidian/`
   - Windows: `%APPDATA%\obsidian\`

   With several vaults, let the person choose. A vault is a folder that contains `.obsidian`. The plugin needs Obsidian 1.8.7 or newer (Settings → General shows the version).
2. **Copy the plugin.** Put `main.js`, `manifest.json` and `styles.css` in `<vault>/.obsidian/plugins/progress-roadmap/`.
3. **Offer the example.** Ask before copying the `example` folder into the top of the vault, even if they ask you to do everything. It is a small cooking course with ten lessons and a PDF.
4. **Ask the person to switch it on.** In Obsidian: Settings → Community plugins, turn community plugins on if asked, press refresh, switch on Progress Roadmap. Leave this to them: it lets third-party code run in their vault, so do not edit `community-plugins.json` yourself, even if they ask you to do everything. If the plugin is not listed, see the table in the README.
5. **Check it.** Ask them to open `Home cooking`, or any note with a `roadmap` block. If they see sections with bars instead of code, the plugin is running.

## Walk them through it

Go one step at a time. Say what to do and what they should see, then wait for their answer. The steps use the example.

1. **Look.** Open `Home cooking`. Four sections joined by lines, and a dot on *Basics*, where the next lesson is. Click *Heat* to see its lessons below.
2. **Continue.** Press **Continue: 1 Knife skills**. The lesson's note opens with the PDF beside it, on that lesson's page.
3. **Stop and come back.** Turn to the next page in the PDF, wait a few seconds and go back to `Home cooking`. The button now says "page 2" and opens there.
4. **Read, then done.** Click a lesson's status once: *Read*. Click again: *Done*, and its checkbox further down is ticked. Click *Done* to go back.
5. **By priority.** Switch the view. Deep lessons come first, then Read once, then Skim.
6. **Make it theirs.** Ask what they are learning, and offer to make a roadmap for it.

## Make a roadmap for them

Works for a book, course, playlist or syllabus: anything with parts. Follow [skills/make-a-roadmap/SKILL.md](skills/make-a-roadmap/SKILL.md).

## Change the code

- `main.js` is the source, and what Obsidian runs. In order: reading the note (`parseSections` to `linkTarget`), the `Roadmap` class that draws the block, the plugin class that remembers PDF pages.
- Run `node --test` after every change. The tests cover the pure functions in `internals`.
- The tests do not cover Obsidian itself. After changing drawing, statuses or PDFs, try the example in a test vault, in both reading and editing view.
- Keep these promises:
  - All progress lives in the person's notes. Only the open view and the last page are stored on the device.
  - Changing a status edits one checkbox and the `status` and `read` properties, nothing else.
- Following the PDF page uses a part of Obsidian that is not a public API; the code says where. If it breaks, lessons should still open at their first page.
- For a release, raise `version` in both `manifest.json` and `package.json`, push, then push an annotated tag with the same number (`git tag -a 0.3.0`). Its message becomes the release notes. `.github/workflows/release.yml` runs the tests, signs the files and publishes them.
