// Checks a roadmap note without Obsidian: node check.js <roadmap note> <vault folder>
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");

const load = Module._load;
Module._load = (name, ...rest) => (name === "obsidian" ? { MarkdownRenderChild: class {}, Modal: class {}, Plugin: class {} } : load(name, ...rest));
const { parseSections } = require("../../main.js").internals;

const [note, vault] = process.argv.slice(2);
if (!note || !vault) {
  console.error("Usage: node check.js <roadmap note> <vault folder>");
  process.exit(2);
}
const text = fs.readFileSync(note, "utf8");
const block = text.match(/^```roadmap\n([\s\S]*?)^```/m)?.[1];
const notes = new Map(); // lower-case name -> paths
for (const file of fs.readdirSync(vault, { recursive: true })) {
  if (!file.endsWith(".md") || file.startsWith(".")) continue;
  const name = path.basename(file, ".md").toLowerCase();
  notes.set(name, [...(notes.get(name) || []), file]);
}

const problems = [];
if (block === undefined) problems.push("There is no roadmap block.");
const sections = [...parseSections(text)].filter(([, lessons]) => lessons.length);
const names = sections.map(([name]) => name);
for (const [name, lessons] of sections) {
  console.log(`${name}: ${lessons.length} lessons, ${lessons.filter((lesson) => lesson.ticked).length} done`);
  for (const { target, title } of lessons) {
    const found = notes.get(path.basename(target).toLowerCase()) || [];
    if (!found.length) problems.push(`No note for "${title}" (${target}).`);
    if (found.length > 1 && !target.includes("/")) problems.push(`Several notes are called "${target}": ${found.join(", ")}.`);
  }
}
for (const line of (block || "").split("\n")) {
  const edge = line.match(/^\s*-\s*["']?(.+?)\s*>\s*(.+?)["']?\s*$/);
  for (const end of edge?.slice(1) || []) if (!names.includes(end)) problems.push(`The edge "${edge[1]} > ${edge[2]}" uses "${end}", which is not a section with lessons.`);
}
const layout = block?.match(/^layout:[^\n]*\n((?:[ \t]*-.*\n?)*)/m)?.[1];
const shown = layout?.split("\n").flatMap((line) => line.replace(/^\s*-\s*/, "").replace(/^\[|\]\s*$/g, "").split(",")).map((name) => name.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
if (shown) {
  for (const name of shown) if (!names.includes(name)) problems.push(`The layout has "${name}", which is not a section with lessons.`);
  for (const name of names) if (!shown.includes(name)) problems.push(`"${name}" is not in the layout, so it is not shown.`);
}
console.log(problems.length ? `\nProblems:\n- ${problems.join("\n- ")}` : "\nNo problems found.");
process.exitCode = problems.length ? 1 : 0;
