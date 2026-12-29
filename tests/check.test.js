const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const check = (note, vault) => spawnSync(process.execPath, [path.join(root, "skills/make-a-roadmap/check.js"), note, vault], { encoding: "utf8" });

test("the example has no problems", () => {
  const { status, stdout } = check(path.join(root, "example/Home cooking.md"), path.join(root, "example"));
  assert.equal(status, 0, stdout);
  assert.match(stdout, /Basics: 3 lessons, 0 done/);
});

test("missing notes and names that do not match are reported", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "roadmap-"));
  try {
    const note = path.join(dir, "map.md");
    fs.writeFileSync(note, "```roadmap\nlayout:\n  - [A, Nope]\nedges:\n  - A > C\n```\n# A\n- [ ] [[gone]]\n# B\n- [ ] [[map]]\n");
    const { status, stdout } = check(note, dir);
    assert.equal(status, 1);
    for (const problem of [/No note for "gone"/, /layout has "Nope"/, /uses "C"/, /"B" is not in the layout/]) assert.match(stdout, problem);
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});
