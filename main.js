// Progress Roadmap: draws a ```roadmap block from the note it sits in.
//
// Sections are the note's headings; chapters are the checkboxes under them that link to a note.
//   ticked box in this note           -> done (always wins)
//   `status: read` in the linked note -> read
//   anything else                     -> todo
// So the notes hold all progress, and can be edited by hand or by other tools.
//
// "(T1)" or "(T2; a hint)" after a link gives the chapter's tier and hint. With tiers, the
// roadmap also offers a "By priority" view: one pass through the chapters per tier.
//
// Plain JavaScript on purpose: there is no build step, this file is what Obsidian runs.
const { Keymap, MarkdownRenderChild, Menu, Modal, Notice, Plugin, Setting, TFile, parseYaml, setIcon } = require("obsidian");

const STATUSES = ["todo", "read", "done"];
const LABELS = ["To do", "Read", "Done"]; // what those are called, unless the block has `labels:`
const NEXT_STATUS = { todo: "read", read: "done" }; // leaving "done" goes through a menu
const TASK = /^(\s*[-*+] \[)(.)(\] .*?\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\].*)$/;
const TIER = /\((T[123])(?:;\s*([^)]*))?\)/;
const TIERS = { T1: "Deep", T2: "Read once", T3: "Skim" };
const HEADING = /^(#{1,6})\s+(?:\d+\.\s+)?(.+?)\s*$/;
const NODE_HEIGHT = 58;
const ROW_HEIGHT = 96;

// "### 1. Processes" and "### Processes" are both the section "Processes".
function parseSections(text) {
  const sections = new Map();
  let current = null;
  let inFence = false;
  for (const line of text.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const heading = line.match(HEADING);
    if (heading) {
      current = sections.get(heading[2]) || []; // a repeated heading adds to the same section
      sections.set(heading[2], current);
      continue;
    }
    const task = line.match(TASK);
    if (task && current) {
      const tier = line.slice(line.indexOf("]]") + 2).match(TIER);
      current.push({
        target: task[4].trim(),
        title: (task[5] || task[4]).trim(),
        ticked: /x/i.test(task[2]),
        tier: tier?.[1],
        hint: tier?.[2]?.trim(),
      });
    }
  }
  return sections;
}

// Checkboxes that look like lessons but link to no note. Indented ones are details of a lesson.
function countUnlinked(text, names) {
  let counted = false;
  let inFence = false;
  let count = 0;
  for (const line of text.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    if (inFence) continue;
    const heading = line.match(HEADING);
    if (heading) counted = !names || names.includes(heading[2]);
    else if (counted && /^[-*+] \[.\] /.test(line) && !TASK.test(line)) count++;
  }
  return count;
}

// One pass per tier, each in note order. `early` lists chapter numbers that join pass 1
// whatever their tier, because Deep chapters build on them.
function parsePasses(chapters, early = []) {
  const isEarly = (c) => early.some((n) => c.title.split(" ")[0] === String(n));
  const unknown = early.filter((n) => !chapters.some((c) => c.title.split(" ")[0] === String(n)));
  if (unknown.length) throw new Error(`\`first-pass\` names a chapter that is not in this note: ${unknown.join(", ")}.`);
  const passOf = (c) => (isEarly(c) ? "T1" : c.tier || "T3");
  return Object.keys(TIERS)
    .map((tier) => {
      const members = chapters.filter((c) => passOf(c) === tier);
      const extra = members.filter((c) => c.tier !== tier && isEarly(c)).map((c) => c.title.split(" ")[0]);
      return { tier, name: TIERS[tier] + (extra.length ? `, plus ${extra.join(" and ")}` : ""), chapters: members };
    })
    .filter((pass) => pass.chapters.length)
    .map((pass, i) => ({ ...pass, name: `Pass ${i + 1}: ${pass.name}` }));
}

function setTick(text, target, ticked) {
  return text
    .split("\n")
    .map((line) => {
      const task = line.match(TASK);
      return task && task[4].trim() === target ? task[1] + (ticked ? "x" : " ") + task[3] : line;
    })
    .join("\n");
}

function statusOf(ticked, noteStatus) {
  if (ticked) return "done";
  // An unticked box beats `status: done` in the note, but the chapter was clearly read.
  return noteStatus === "read" || noteStatus === "done" ? "read" : "todo";
}

function isoDate(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Consecutive days with a chapter read, ending today or yesterday.
function streak(dates, today) {
  const read = new Set(dates);
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!read.has(isoDate(day))) day.setDate(day.getDate() - 1);
  let count = 0;
  while (read.has(isoDate(day))) {
    count++;
    day.setDate(day.getDate() - 1);
  }
  return count;
}

// The names of the three stages, by status.
function parseLabels(labels = LABELS) {
  if (!Array.isArray(labels) || labels.length !== 3) throw new Error("`labels:` needs three names, such as [To do, Watched, Done].");
  return Object.fromEntries(STATUSES.map((status, i) => [status, String(labels[i])]));
}

// Without a `layout:`, sections follow the note, three to a row.
function parseLayout(layout, sections) {
  if (layout !== undefined && !Array.isArray(layout)) throw new Error("`layout:` must be a list of rows.");
  if (layout) return layout.map((row) => (Array.isArray(row) ? row : [row]));
  const names = [...sections].filter(([, chapters]) => chapters.length).map(([name]) => name);
  if (!names.length) throw new Error("add headings with linked checkboxes under them, such as `- [ ] [[My first chapter]]`.");
  return Array.from({ length: Math.ceil(names.length / 3) }, (_, i) => names.slice(i * 3, i * 3 + 3));
}

// Accepts "book.pdf" and "[[book.pdf]]", also with the quote marks that YAML needs typed into the
// properties box, where they become part of the text.
const linkTarget = (value) => (typeof value === "string" && value.trim().replace(/^(["'])(.*)\1$/, "$2").replace(/^\[\[|\]\]$/g, "").split(/[|#]/)[0].trim()) || null;

// A new lesson note goes next to the course page, unless its link names a folder.
function lessonPath(target, sourcePath) {
  const name = target.endsWith(".md") ? target : `${target}.md`;
  return name.includes("/") ? name : sourcePath.slice(0, sourcePath.lastIndexOf("/") + 1) + name;
}

function lessonNote(pdf, page) {
  return pdf ? `---\npdf: ${JSON.stringify(`[[${pdf}]]`)}\npdf_page: ${page}\n---\n` : "";
}

// Whether a page is where it should be: `offset` is how far its top is below the top of the view.
// The last page may be too short to reach the top.
function landed(offset, { scrollTop, scrollHeight, clientHeight }) {
  return Math.abs(offset) <= 10 || (offset > 0 && scrollTop + clientHeight >= scrollHeight - 1);
}

// Asks where a lesson is in its PDF, the first time it is opened. `pageOf` gives the page an open
// PDF is on.
class SetUpLesson extends Modal {
  constructor(app, { title, pdfs, suggested, pageOf, onDone }) {
    super(app);
    Object.assign(this, { title, pdfs, pageOf, onDone, pdf: suggested?.path || "" });
  }

  onOpen() {
    this.titleEl.setText(`Set up "${this.title}"`);
    let typed = false;
    let input;
    const pageRow = new Setting(this.contentEl).setName("First page").setDesc("Where this lesson starts, counted from the start of the PDF.");
    const show = () => {
      pageRow.settingEl.toggle(Boolean(this.pdf));
      if (!typed) input.setValue(String(this.pageOf(this.pdf) || ""));
    };
    pageRow.addText((text) => {
      input = text;
      text.inputEl.type = "number";
      text.inputEl.min = "1";
      text.onChange(() => (typed = true));
    });
    const pdfRow = new Setting(this.contentEl).setName("PDF").addDropdown((menu) => {
      menu.addOption("", "No PDF");
      for (const pdf of this.pdfs) menu.addOption(pdf.path, pdf.name);
      menu.setValue(this.pdf).onChange((value) => {
        this.pdf = value;
        show();
      });
    });
    this.contentEl.prepend(pdfRow.settingEl);
    const submit = () => {
      const page = Number(input.getValue());
      if (this.pdf && !(Number.isInteger(page) && page > 0)) {
        new Notice("Roadmap: enter the page this lesson starts on.");
        input.inputEl.focus();
        return;
      }
      this.close();
      this.onDone(this.pdfs.find((pdf) => pdf.path === this.pdf) || null, page);
    };
    new Setting(this.contentEl).addButton((button) => button.setButtonText("Create note").setCta().onClick(submit));
    input.inputEl.addEventListener("keydown", (event) => event.key === "Enter" && submit());
    show();
    // Obsidian focuses the first field after this, but the page is what needs typing.
    if (this.pdf) window.setTimeout(() => input.inputEl.select());
  }

  onClose() {
    this.contentEl.empty();
  }
}

class Roadmap extends MarkdownRenderChild {
  constructor(el, plugin, source, sourcePath) {
    super(el);
    this.plugin = plugin;
    this.app = plugin.app;
    this.source = source;
    this.sourcePath = sourcePath;
    this.drawId = 0;
  }

  onload() {
    this.registerEvent(
      this.app.metadataCache.on("changed", (file) => {
        if (file.path === this.sourcePath || this.linked?.has(file.path) || this.wasMissing()) this.draw();
      })
    );
    this.plugin.roadmaps.add(this);
    this.draw();
  }

  onunload() {
    this.plugin.roadmaps.delete(this);
  }

  // Whether a chapter's note has been created since the last draw.
  wasMissing() {
    return [...(this.missing || [])].some((target) => this.app.metadataCache.getFirstLinkpathDest(target, this.sourcePath));
  }

  // Obsidian can hold several copies of one note (reading and editing); keep them alike.
  redrawAll() {
    for (const roadmap of this.plugin.roadmaps) if (roadmap.sourcePath === this.sourcePath) roadmap.draw();
  }

  // View and collapsed lists are remembered per note, on this device only.
  prefs() {
    return this.app.loadLocalStorage(`progress-roadmap:${this.sourcePath}`) || {};
  }

  setPref(key, value) {
    this.app.saveLocalStorage(`progress-roadmap:${this.sourcePath}`, { ...this.prefs(), [key]: value });
    this.redrawAll();
  }

  make(tag, cls, text) {
    const el = this.containerEl.ownerDocument.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  svg(tag, attrs) {
    const el = this.containerEl.ownerDocument.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    return el;
  }

  async draw() {
    const id = ++this.drawId;
    let content;
    try {
      const data = await this.read();
      if (id !== this.drawId) return;
      content = [this.header(data)];
      if (data.byPriority) content.push(...this.passList(data));
      else content.push(this.graph(data), this.panel(data));
    } catch (error) {
      if (id !== this.drawId) return;
      content = [this.make("div", "rm-error", `Roadmap: ${error.message}`)];
    }
    const focused = this.containerEl.ownerDocument.activeElement?.dataset?.rmKey;
    this.containerEl.classList.add("rm");
    const before = this.measure();
    this.containerEl.replaceChildren(...content);
    this.animateFrom(before);
    if (focused) {
      const match = [...this.containerEl.querySelectorAll("[data-rm-key]")].find((el) => el.dataset.rmKey === focused);
      match?.focus({ preventScroll: true });
    }
  }

  // Bars and the ring are rebuilt on every draw, so to animate them we note where each one is
  // right now (even mid-transition), start the new one there and let CSS move it.
  measure() {
    const values = new Map();
    for (const el of this.containerEl.querySelectorAll("[data-rm-fill]")) {
      const style = el.ownerDocument.defaultView.getComputedStyle(el);
      values.set(el.dataset.rmFill, { transform: style.transform, strokeDashoffset: style.strokeDashoffset });
    }
    return values;
  }

  animateFrom(before) {
    const moving = [];
    for (const el of this.containerEl.querySelectorAll("[data-rm-fill]")) {
      const start = before.get(el.dataset.rmFill);
      if (!start) continue;
      const property = el.tagName === "path" ? "strokeDashoffset" : "transform";
      moving.push([el, property, el.style[property]]);
      el.style.transition = "none";
      el.style[property] = start[property];
    }
    if (!moving.length) return;
    this.containerEl.getBoundingClientRect(); // commit the start position
    for (const [el, property, end] of moving) {
      el.style.transition = "";
      el.style[property] = end;
    }
  }

  async read() {
    const config = parseYaml(this.source) || {};
    this.labels = parseLabels(config.labels);
    const file = this.app.vault.getAbstractFileByPath(this.sourcePath);
    if (!(file instanceof TFile)) throw new Error("this note could not be read.");
    const text = await this.app.vault.cachedRead(file);
    const parsed = parseSections(text);

    const nodes = new Map();
    const layout = parseLayout(config.layout, parsed);
    this.linked = new Set();
    this.missing = new Set();
    layout.forEach((row, rowIndex) => {
      row.forEach((name, column) => {
        if (!name) return;
        const chapters = parsed.get(name);
        if (!chapters?.length) throw new Error(`no linked checkboxes under a heading called "${name}".`);
        for (const chapter of chapters) {
          chapter.file = this.app.metadataCache.getFirstLinkpathDest(chapter.target, this.sourcePath);
          const props = (chapter.file && this.app.metadataCache.getFileCache(chapter.file)?.frontmatter) || {};
          if (chapter.file) this.linked.add(chapter.file.path);
          else this.missing.add(chapter.target);
          chapter.status = statusOf(chapter.ticked, props.status);
          // A note may name its own PDF; otherwise the block's PDF is used.
          const ownPdf = linkTarget(props.pdf);
          chapter.pdf = ownPdf || linkTarget(config.pdf);
          chapter.pdfPage = chapter.pdf ? Number(props.pdf_page) || (ownPdf ? 1 : null) : null;
          chapter.pdfEnd = Number(props.pdf_page_end) || null;
          chapter.read = props.read;
        }
        nodes.set(name, { name, chapters, x: ((column + 0.5) / row.length) * 100, y: rowIndex * ROW_HEIGHT });
      });
    });

    // Without a `pdf_page_end`, a chapter ends where the next one in the same PDF starts.
    const chapters = [...nodes.values()].flatMap((node) => node.chapters).filter((chapter) => chapter.pdfPage);
    for (const chapter of chapters) {
      const later = chapters.filter((other) => other.pdf === chapter.pdf && other.pdfPage > chapter.pdfPage).map((other) => other.pdfPage);
      chapter.lastPage = chapter.pdfEnd ?? (later.length ? Math.min(...later) - 1 : null);
      // Resume only while still reading; revising starts from the first page.
      chapter.openAt = (chapter.status === "todo" && this.plugin.pages()[chapter.target]) || chapter.pdfPage;
    }

    const edges = (config.edges || []).map((edge) => {
      const ends = String(edge).split(">").map((name) => nodes.get(name.trim()));
      if (ends.length !== 2 || !ends[0] || !ends[1]) throw new Error(`cannot draw the edge "${edge}".`);
      return ends;
    });

    // "Next" follows the order of the headings in the note, not the layout.
    const ordered = [...parsed.keys()].filter((name) => nodes.has(name)).flatMap((name) => nodes.get(name).chapters);
    let selected = this.plugin.selected.get(this.sourcePath);
    if (!nodes.has(selected)) {
      const next = ordered.find((c) => c.status === "todo") || ordered[0];
      selected = [...nodes.values()].find((n) => n.chapters.includes(next)).name;
    }
    const hasTiers = ordered.some((c) => c.tier);
    const passes = hasTiers ? parsePasses(ordered, config["first-pass"]) : [];
    const byPriority = hasTiers && this.prefs().view === "priority";
    const next = (byPriority ? passes.flatMap((pass) => pass.chapters) : ordered).find((c) => c.status === "todo");
    this.chapters = ordered;
    const unlinked = countUnlinked(text, config.layout && layout.flat());
    return { config, unlinked, nodes, edges, ordered, selected, hasTiers, passes, byPriority, next, height: (layout.length - 1) * ROW_HEIGHT + NODE_HEIGHT };
  }

  header({ config, unlinked, ordered, hasTiers, byPriority, next }) {
    const total = ordered.length;
    const count = (status) => ordered.filter((c) => c.status === status).length;
    const done = count("done");
    const read = count("read");
    const header = this.make("div", "rm-header");
    this.containerEl.style.setProperty("--rm-tag-rgb", `var(--color-${config.tags || "blue"}-rgb)`);

    const ring = this.gauge(ordered, hasTiers);
    const summary = this.make("div", "rm-summary");
    if (next) {
      const button = this.make("button", "rm-continue mod-cta", `Continue: ${next.title}`);
      if (next.openAt > next.pdfPage) button.append(` · page ${next.openAt - next.pdfPage + 1}`);
      button.dataset.rmKey = "continue";
      button.setAttribute("aria-label", `Open ${next.title}`); // the visible title can be cut short
      button.addEventListener("click", () => this.openChapter(next));
      summary.append(button);
    } else {
      summary.append(this.make("div", "rm-finished", done < total ? "Nothing left to start" : unlinked ? "Every linked chapter is done" : "Every chapter is done"));
    }
    if (unlinked) {
      const [boxes, names] = unlinked === 1 ? ["1 checkbox is", "its name"] : [`${unlinked} checkboxes are`, "their names"];
      summary.append(this.make("div", "rm-muted", `${boxes} left out. Put ${names} in [[double brackets]] to add ${unlinked === 1 ? "it" : "them"}.`));
    }
    // Every row is always present, even at zero, so the page below never shifts.
    const tiers = this.make("div", "rm-tiers");
    if (hasTiers) {
      for (const [tier, name] of Object.entries(TIERS)) {
        const members = ordered.filter((c) => c.tier === tier);
        if (!members.length) continue;
        const item = this.make("span", "rm-tier-count");
        item.append(this.tag(tier, name), this.make("span", "", `${members.filter((c) => c.status === "done").length}/${members.length}`));
        tiers.append(item);
      }
    }
    const revise = this.make("span", "rm-tier-count rm-revise");
    revise.append(this.make("span", "", "To revise"), this.make("span", "", String(read)));
    revise.setAttribute("aria-label", `${read} ${this.labels.read.toLowerCase()} but not ${this.labels.done.toLowerCase()} yet`);
    tiers.append(revise);
    summary.append(tiers);
    if (config.streak === true) {
      const days = streak(ordered.filter((c) => c.status !== "todo" && c.read).map((c) => String(c.read)), new Date());
      summary.append(this.make("div", "rm-muted", `Streak: ${days} ${days === 1 ? "day" : "days"}`));
    }
    header.append(ring, summary);
    if (hasTiers) {
      const toggle = this.make("div", "rm-toggle");
      for (const [view, text] of [["topic", "By topic"], ["priority", "By priority"]]) {
        const button = this.make("button", "", text);
        button.dataset.rmKey = `view:${view}`;
        button.setAttribute("aria-pressed", String((view === "priority") === byPriority));
        button.addEventListener("click", () => this.setPref("view", view));
        toggle.append(button);
      }
      header.append(toggle);
    }
    return header;
  }

  // A 270-degree arc with one segment per tier, sized by how many chapters the tier has.
  gauge(ordered, hasTiers) {
    const SWEEP = 270;
    const GAP = 15; // degrees between segments, leaving room for the round ends
    const groups = (hasTiers ? Object.keys(TIERS) : [undefined])
      .map((tier) => ({ tier, chapters: ordered.filter((c) => c.tier === tier) }))
      .filter((group) => group.chapters.length);
    const counted = groups.reduce((sum, group) => sum + group.chapters.length, 0);
    const perChapter = (SWEEP - GAP * (groups.length - 1)) / counted;
    const point = (degrees) => {
      const angle = (degrees * Math.PI) / 180;
      return `${(50 + 43 * Math.cos(angle)).toFixed(2)} ${(50 + 43 * Math.sin(angle)).toFixed(2)}`;
    };

    const done = ordered.filter((c) => c.status === "done").length;
    const gauge = this.svg("svg", { viewBox: "0 0 100 88", class: "rm-gauge", role: "img" });
    const spoken = [`${done} of ${ordered.length} chapters done`];
    let from = 135; // bottom left, then clockwise
    for (const { tier, chapters } of groups) {
      const size = chapters.length;
      const to = from + size * perChapter;
      const d = `M${point(from)}A43 43 0 ${to - from > 180 ? 1 : 0} 1 ${point(to)}`;
      const finished = chapters.filter((c) => c.status === "done").length;
      const read = chapters.filter((c) => c.status === "read").length;
      const segment = this.svg("g", { class: tier ? `is-${tier.toLowerCase()}` : "" });
      for (const [cls, value] of [["rm-gauge-track", size], ["rm-gauge-read", finished + read], ["rm-gauge-done", finished]]) {
        const arc = this.svg("path", { d, pathLength: size, "stroke-dasharray": `${size} ${size * 2}`, class: cls });
        arc.style.strokeDashoffset = `${size - value}px`;
        if (!value) arc.style.opacity = "0"; // a round end would still show as a dot at zero
        arc.dataset.rmFill = `${cls}:${tier}`;
        segment.appendChild(arc);
      }
      gauge.appendChild(segment);
      if (tier) spoken.push(`${TIERS[tier]} ${finished} of ${size}`);
      from = to + GAP;
    }
    gauge.setAttribute("aria-label", spoken.join(", "));
    for (const [y, cls, text] of [[51, "rm-gauge-count", done], [65, "rm-gauge-note", `/${ordered.length}`], [77, "rm-gauge-note", this.labels.done]]) {
      const label = this.svg("text", { x: 50, y, "text-anchor": "middle", class: cls });
      label.textContent = text;
      gauge.appendChild(label);
    }
    return gauge;
  }

  graph({ nodes, edges, selected, height, next }) {
    const graph = this.make("div", "rm-graph");
    graph.style.height = `${height}px`;
    const lines = this.svg("svg", { viewBox: `0 0 100 ${height}`, preserveAspectRatio: "none", class: "rm-lines", "aria-hidden": "true" });
    for (const [from, to] of edges) {
      const top = from.y + NODE_HEIGHT;
      const middle = (top + to.y) / 2;
      lines.appendChild(this.svg("path", { d: `M${from.x} ${top}C${from.x} ${middle} ${to.x} ${middle} ${to.x} ${to.y}` }));
    }
    graph.append(lines);

    for (const node of nodes.values()) {
      const total = node.chapters.length;
      const done = node.chapters.filter((c) => c.status === "done").length;
      const read = node.chapters.filter((c) => c.status === "read").length;
      const button = this.make("button", "rm-node");
      button.dataset.rmKey = `node:${node.name}`;
      button.style.left = `${node.x}%`;
      button.style.top = `${node.y}px`;
      button.style.height = `${NODE_HEIGHT}px`;
      button.setAttribute("aria-pressed", String(node.name === selected));
      if (done === total) button.classList.add("is-complete");
      const label = this.make("span", "rm-node-label");
      const name = this.make("span", "", node.name);
      if (node.chapters.includes(next)) {
        const here = this.make("span", "rm-here");
        here.setAttribute("role", "img");
        here.setAttribute("aria-label", "Your next chapter is here");
        name.append(here);
      }
      label.append(name, this.make("span", "rm-muted", `${done}/${total}`));
      button.append(label, this.bar(`node:${node.name}`, done, read, total));
      button.addEventListener("click", () => {
        this.plugin.selected.set(this.sourcePath, node.name);
        this.redrawAll();
      });
      graph.append(button);
    }
    return graph;
  }

  bar(key, done, read, total) {
    const bar = this.make("span", "rm-bar");
    for (const [cls, value] of [["rm-bar-read", done + read], ["rm-bar-done", done]]) {
      const part = this.make("span", cls);
      part.dataset.rmFill = `${key}:${cls}`;
      part.style.transform = `scaleX(${value / total})`;
      bar.append(part);
    }
    return bar;
  }

  tag(tier, name = TIERS[tier]) {
    return this.make("span", `rm-tag is-${tier.toLowerCase()}`, name);
  }

  panel({ nodes, selected }) {
    return this.list({ key: "topic", name: selected, chapters: nodes.get(selected).chapters, open: true, section: selected });
  }

  // The pass you are on starts open and the others closed, until you open or close them.
  passList({ passes }) {
    const current = passes.find((pass) => pass.chapters.some((c) => c.status === "todo")) || passes[0];
    return passes.map((pass, i) =>
      this.list({ key: `pass${i + 1}`, name: pass.name, chapters: pass.chapters, open: pass === current, tier: pass.tier })
    );
  }

  list({ key, name, chapters, open, tier, section }) {
    const isOpen = this.prefs()[`open:${key}`] ?? open;
    const done = chapters.filter((c) => c.status === "done").length;
    const read = chapters.filter((c) => c.status === "read").length;
    const panel = this.make("div", "rm-panel");

    const title = this.make("button", "rm-panel-title");
    title.dataset.rmKey = `list:${key}`;
    title.setAttribute("aria-expanded", String(isOpen));
    title.append(
      this.make("span", "rm-chevron"),
      this.make("span", "rm-panel-name", name),
      this.make("span", "rm-muted", `${done} of ${chapters.length} done`)
    );
    title.addEventListener("click", () => this.setPref(`open:${key}`, !isOpen));
    panel.append(title);
    if (tier) panel.append(this.bar(key, done, read, chapters.length));
    if (!isOpen) return panel;

    const rows = this.make("div", "rm-rows");
    for (const chapter of chapters) {
      const row = this.make("div", "rm-row");
      const button = this.make("button", `rm-status is-${chapter.status}`, this.labels[chapter.status]);
      button.dataset.rmKey = `status:${chapter.target}`;
      const change = (status) => {
        if (section) this.plugin.selected.set(this.sourcePath, section); // stay on this section after the change
        this.setStatus(chapter, status);
      };
      if (chapter.status === "done") {
        button.setAttribute("aria-label", `${chapter.title}: ${this.labels.done}. Change`);
        button.setAttribute("aria-haspopup", "menu");
        button.addEventListener("click", () => this.undoMenu(button, change));
      } else {
        const to = NEXT_STATUS[chapter.status];
        button.setAttribute("aria-label", `${chapter.title}: ${this.labels[chapter.status]}. Change to ${this.labels[to]}`);
        button.addEventListener("click", () => change(to));
      }
      const text = this.make("div", "rm-chapter");
      text.append(this.link(chapter));
      if (chapter.hint) text.append(this.make("div", "rm-hint", chapter.hint));
      row.append(button, text);
      // Inside a pass the title already names the tier, so tag only the exceptions.
      if (chapter.tier && chapter.tier !== tier) row.append(this.tag(chapter.tier));
      if (chapter.pdfPage) {
        const pdf = this.make("button", "rm-pdf clickable-icon");
        pdf.dataset.rmKey = `pdf:${chapter.target}`;
        pdf.setAttribute("aria-label", `Open the PDF at page ${chapter.openAt}`);
        setIcon(pdf, "file-text");
        pdf.addEventListener("click", () => this.openPdf(chapter));
        row.append(pdf);
      }
      rows.append(row);
    }
    panel.append(rows);
    return panel;
  }

  undoMenu(button, change) {
    const box = button.getBoundingClientRect();
    new Menu()
      .addItem((item) => item.setTitle(`Back to ${this.labels.read}`).setIcon("undo-2").onClick(() => change("read")))
      .addItem((item) => item.setTitle(`Reset to ${this.labels.todo}`).setIcon("rotate-ccw").onClick(() => change("todo")))
      .showAtPosition({ x: box.left, y: box.bottom + 4 }, button.ownerDocument);
  }

  // The note opens here and the PDF beside it, with the cursor left in the note.
  async openChapter(chapter) {
    const { workspace } = this.app;
    if (!chapter.file) return this.setUp(chapter);
    await workspace.openLinkText(chapter.target, this.sourcePath);
    const note = workspace.getMostRecentLeaf();
    if (!chapter.pdfPage) return;
    await this.openPdf(chapter, note);
  }

  // The first time a lesson is opened its note does not exist. Ask for its PDF and page, unless
  // the course has no PDF.
  setUp(chapter) {
    const { vault, metadataCache } = this.app;
    const pdfs = vault.getFiles().filter((file) => file.extension === "pdf").sort((a, b) => a.path.localeCompare(b.path));
    const linked = Object.keys(metadataCache.resolvedLinks[this.sourcePath] || {});
    const suggested =
      [chapter, ...this.chapters].map((c) => c.pdf && metadataCache.getFirstLinkpathDest(c.pdf, c.file?.path || this.sourcePath)).find(Boolean) ||
      pdfs.find((pdf) => linked.includes(pdf.path));
    const create = async (pdf, page) => {
      try {
        await this.createNote(chapter, pdf, page);
      } catch (error) {
        new Notice(`Roadmap: ${error.message}`);
      }
    };
    if (!pdfs.length || (!suggested && this.prefs().noPdf)) return create(null);
    new SetUpLesson(this.app, {
      title: chapter.title,
      pdfs,
      suggested,
      pageOf: (path) => this.plugin.pageIn(path),
      onDone: (pdf, page) => {
        if (!pdf && !suggested) this.setPref("noPdf", true); // do not ask again for this course
        create(pdf, page);
      },
    }).open();
  }

  async createNote(chapter, pdf, page) {
    const { vault, metadataCache } = this.app;
    const path = lessonPath(chapter.target, this.sourcePath);
    const folder = path.slice(0, path.lastIndexOf("/"));
    if (path.includes("/") && !vault.getAbstractFileByPath(folder)) await vault.createFolder(folder);
    const note = await vault.create(path, lessonNote(pdf && metadataCache.fileToLinktext(pdf, path), page));
    // Obsidian reads the new properties a moment later.
    for (let tries = 0; pdf && tries < 40 && !metadataCache.getFileCache(note)?.frontmatter; tries++) await sleep(50);
    const { ordered } = await this.read();
    const created = ordered.find((c) => c.target === chapter.target);
    if (created?.file) await this.openChapter(created);
  }

  // Obsidian can drop the page, or go back to the first one, while a PDF is still loading. A pane
  // that was scrolled also keeps its offset, and lands halfway down the new page. Ask again until
  // the top of the page has held for a moment.
  async settleOn(leaf, page) {
    for (let tries = 0, held = 0; tries < 100 && held < 5; tries++) {
      await sleep(50);
      const viewer = leaf.view?.viewer?.child?.pdfViewer?.pdfViewer;
      const div = viewer?.pdfDocument && viewer.getPageView(page - 1)?.div;
      if (!div) continue;
      if (landed(div.getBoundingClientRect().top - viewer.container.getBoundingClientRect().top, viewer.container)) held++;
      else {
        held = 0;
        viewer.scrollPageIntoView({ pageNumber: page });
      }
    }
  }

  // Reuse the pane that already shows this PDF instead of opening another one.
  async openPdf(chapter, note = null) {
    const { workspace, metadataCache } = this.app;
    const file = metadataCache.getFirstLinkpathDest(chapter.pdf, chapter.file?.path || this.sourcePath);
    if (!file) {
      new Notice(`Roadmap: "${chapter.pdf}" is not in this vault.`);
      return;
    }
    this.plugin.trackPage(); // catch a page turned since the last check
    const page = (chapter.status === "todo" && this.plugin.pages()[chapter.target]) || chapter.pdfPage;
    const open = this.plugin.pdfLeaf(file.path);
    const leaf = open || workspace.getLeaf("split");
    await leaf.openFile(file, { active: !note, eState: { subpath: `#page=${page}` } });
    await workspace.revealLeaf(leaf);
    if (note) workspace.setActiveLeaf(note, { focus: true });
    await this.settleOn(leaf, page);
    this.plugin.startReading({ pdf: file.path, target: chapter.target, first: chapter.pdfPage, last: chapter.lastPage });
  }

  link(chapter) {
    const { title, target, file } = chapter;
    const link = this.make("a", "internal-link", title);
    link.href = target;
    link.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (file) this.app.workspace.openLinkText(target, this.sourcePath, Keymap.isModEvent(event));
      else this.setUp(chapter);
    });
    return link;
  }

  async setStatus(chapter, status) {
    this.plugin.forgetPage(chapter.target);
    try {
      if (chapter.file) {
        await this.app.fileManager.processFrontMatter(chapter.file, (props) => {
          props.status = status;
          if (status === "todo") props.read = null;
          else if (!props.read) props.read = isoDate(new Date());
        });
      } else if (status === "read") {
        new Notice(`Create the note "${chapter.target}" first; that is where "${this.labels.read}" is stored.`);
        return;
      }
      const file = this.app.vault.getAbstractFileByPath(this.sourcePath);
      await this.app.vault.process(file, (text) => setTick(text, chapter.target, status === "done"));
    } catch (error) {
      new Notice(`Roadmap: ${error.message}`);
    }
  }
}

const PAGES_KEY = "progress-roadmap-pages"; // chapter note -> PDF page you were last on
const READING_KEY = "progress-roadmap-reading"; // the chapter last opened from a roadmap

module.exports = class ProgressRoadmapPlugin extends Plugin {
  onload() {
    this.selected = new Map(); // note path -> open section, kept across re-renders
    this.roadmaps = new Set(); // every roadmap currently on screen
    this.registerMarkdownCodeBlockProcessor("roadmap", (source, el, ctx) => {
      ctx.addChild(new Roadmap(el, this, source, ctx.sourcePath));
    });
    this.registerInterval(window.setInterval(() => this.trackPage(), 2000));
  }

  pages() {
    return this.app.loadLocalStorage(PAGES_KEY) || {};
  }

  pdfLeaf(path) {
    return this.app.workspace.getLeavesOfType("pdf").find((leaf) => leaf.getViewState().state?.file === path);
  }

  // Not a public API. If Obsidian changes it, chapters simply open at their first page.
  pageIn(path) {
    return this.pdfLeaf(path)?.view?.viewer?.child?.pdfViewer?.pdfViewer?.currentPageNumber;
  }

  startReading(reading) {
    this.app.saveLocalStorage(READING_KEY, reading);
  }

  // Only the chapter opened from a roadmap is followed, and only inside its own pages, so
  // looking something up elsewhere in the book does not move your place.
  trackPage() {
    const reading = this.app.loadLocalStorage(READING_KEY);
    if (!reading) return;
    const page = this.pageIn(reading.pdf);
    if (!Number.isInteger(page) || page < reading.first || page > (reading.last ?? Infinity)) return;
    const pages = this.pages();
    if (pages[reading.target] === page) return;
    this.app.saveLocalStorage(PAGES_KEY, { ...pages, [reading.target]: page });
    for (const roadmap of this.roadmaps) roadmap.draw();
  }

  forgetPage(target) {
    const { [target]: _, ...pages } = this.pages();
    this.app.saveLocalStorage(PAGES_KEY, pages);
    if (this.app.loadLocalStorage(READING_KEY)?.target === target) this.app.saveLocalStorage(READING_KEY, null);
  }
};
module.exports.internals = { countUnlinked, landed, lessonNote, lessonPath, linkTarget, parseLabels, parseLayout, parsePasses, parseSections, setTick, statusOf, streak };
