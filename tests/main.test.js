const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");

const load = Module._load;
Module._load = (name, ...rest) => (name === "obsidian" ? { MarkdownRenderChild: class {}, Modal: class {}, Plugin: class {}, TFile: class {} } : load(name, ...rest));
const lib = require("../main.js").internals;

const NOTE = `# Course
### 1. Basics
- [ ] [[knives|1 Knives]] (T1)
- [x] [[salt]] (T2; season early) and more
- [ ] no link here
\`\`\`
- [ ] [[inside-code]]
\`\`\`
## Heat
* [ ] [[folder/boiling#Part|3 Boiling]]
## Empty
`;

test("sections are headings with linked checkboxes", () => {
  const sections = lib.parseSections(NOTE);
  assert.deepEqual([...sections.keys()], ["Course", "Basics", "Heat", "Empty"]);
  assert.deepEqual(sections.get("Basics"), [
    { target: "knives", title: "1 Knives", ticked: false, tier: "T1", hint: undefined },
    { target: "salt", title: "salt", ticked: true, tier: "T2", hint: "season early" },
  ]);
  assert.equal(sections.get("Heat")[0].target, "folder/boiling");
});

test("ticking changes one line only", () => {
  const ticked = lib.setTick(NOTE, "knives", true);
  assert.equal(ticked.split("\n").filter((line, i) => line !== NOTE.split("\n")[i]).length, 1);
  assert.equal(lib.setTick(ticked, "knives", false), NOTE);
});

test("a ticked box wins over the note's status", () => {
  assert.equal(lib.statusOf(true, "todo"), "done");
  assert.equal(lib.statusOf(false, "read"), "read");
  assert.equal(lib.statusOf(false, "done"), "read");
  assert.equal(lib.statusOf(false, "something else"), "todo");
});

test("the layout is optional", () => {
  const sections = new Map(["a", "b", "c", "d"].map((name) => [name, [{}]]).concat([["empty", []]]));
  assert.deepEqual(lib.parseLayout(undefined, sections), [["a", "b", "c"], ["d"]]);
  assert.deepEqual(lib.parseLayout(["a", ["b", "c"]], sections), [["a"], ["b", "c"]]);
  assert.throws(() => lib.parseLayout("a", sections), /list of rows/);
  assert.throws(() => lib.parseLayout(undefined, new Map()), /linked checkboxes/);
});

test("stages can be renamed", () => {
  assert.deepEqual(lib.parseLabels(), { todo: "To do", read: "Read", done: "Done" });
  assert.equal(lib.parseLabels(["New", "Watched", "Known"]).read, "Watched");
  assert.throws(() => lib.parseLabels(["one"]), /three names/);
});

test("a PDF can be a name or a link", () => {
  assert.equal(lib.linkTarget("[[dir/book.pdf#page=2|Book]]"), "dir/book.pdf");
  assert.equal(lib.linkTarget("book.pdf"), "book.pdf");
  assert.equal(lib.linkTarget(undefined), null);
});

test("passes follow the tiers, with exceptions first", () => {
  const chapters = [["1 a", "T2"], ["2 b", "T1"], ["3 c", undefined], ["4 d", "T2"]].map(([title, tier]) => ({ title, tier }));
  const passes = lib.parsePasses(chapters, [1]);
  assert.deepEqual(passes.map((pass) => [pass.name, pass.chapters.map((c) => c.title)]), [
    ["Pass 1: Deep, plus 1", ["1 a", "2 b"]],
    ["Pass 2: Read once", ["4 d"]],
    ["Pass 3: Skim", ["3 c"]],
  ]);
  assert.throws(() => lib.parsePasses(chapters, [9]), /not in this note: 9/);
});

test("a streak may end yesterday", () => {
  const today = new Date(2026, 2, 2);
  assert.equal(lib.streak(["2026-03-01", "2026-02-28"], today), 2);
  assert.equal(lib.streak(["2026-02-28"], today), 0);
});

test("checkboxes without a link are counted, except details and code", () => {
  const text = "- [ ] before any heading\n## A\n- [x] [[one]]\n- [ ] two\n  - [ ] a detail\n```\n- [ ] code\n```\n## B\n- [ ] three\n";
  assert.equal(lib.countUnlinked(text), 2);
  assert.equal(lib.countUnlinked(text, ["A"]), 1); // a layout leaves the other headings out on purpose
});

test("a page has landed when its top is in view, or the PDF cannot scroll further", () => {
  const box = { scrollTop: 500, scrollHeight: 3000, clientHeight: 700 };
  assert.equal(lib.landed(0, box), true);
  assert.equal(lib.landed(-449, box), false);
  assert.equal(lib.landed(300, box), false);
  assert.equal(lib.landed(300, { ...box, scrollTop: 2300 }), true);
});

test("a new lesson note goes next to the course page", () => {
  assert.equal(lib.lessonPath("Active transport", "BIO 101/BIO 101.md"), "BIO 101/Active transport.md");
  assert.equal(lib.lessonPath("Active transport", "Course.md"), "Active transport.md");
  assert.equal(lib.lessonPath("notes/Active transport", "BIO 101/BIO 101.md"), "notes/Active transport.md");
  assert.equal(lib.lessonPath("Active transport.md", "Course.md"), "Active transport.md");
});

test("a new lesson note is connected to its PDF", () => {
  assert.equal(lib.lessonNote("notes.pdf", 6), '---\npdf: "[[notes.pdf]]"\npdf_page: 6\n---\n');
  assert.equal(lib.lessonNote('a "b".pdf', 1), '---\npdf: "[[a \\"b\\".pdf]]"\npdf_page: 1\n---\n');
  assert.equal(lib.lessonNote(null), "");
});

test("the pdf property may keep its quote marks", () => {
  for (const value of ["book.pdf", "[[book.pdf]]", '"[[book.pdf]]"', "'book.pdf'", "[[book.pdf#page=2|Book]]", ' "[[book.pdf]]" ']) assert.equal(lib.linkTarget(value), "book.pdf");
  for (const value of [undefined, null, 3, "", '""']) assert.equal(lib.linkTarget(value), null);
});
