import { decorateTemplateValue, inlineValueHtml, refreshEditedTemplate, valueParagraphOverrides } from "./template-value-html";
import { removeAppliedTemplateData } from "./remove-applied-template";
import { hiddenTemplateRows } from "./template-row-collapse";
import { placeTemplateField } from "./template-field-order";
import { syncCardSectionLinks } from "./template-field-links";
import { refreshTemplateContent, templateInstanceCount } from "./refresh-template-content";
import { readFieldTemplates } from "./apply-content-template";
import { TABLE_LABEL, createTable, readTable } from "./table";
import type { CardSection } from "../types";
import assert from "node:assert/strict";
import test from "node:test";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { DOMParser as ProseMirrorParser, DOMSerializer } from "@tiptap/pm/model";
import { parseHTML } from "linkedom";
import { TemplateRowCollapse } from "./template-row-collapse";
import { ParagraphLayout } from "./paragraph-layout";
import { FieldLabel, FieldTextStyle } from "./field-label";
import { recoverCardSections, repeatCardSectionRow, clearTemplateValues, expandedCardRows, extraRowFieldId, extraRowIndex, insertCardRowRepeat, cardSections, cardSectionsFromText, cardTemplateNodeData, detachCardTemplateData, newHomeworkTemplate, normalizeCardTemplates, renderCardSections, renderCardTemplate, savedHomeworkTemplate } from "./card-templates";

test("field links use stable leaf IDs and reject cycles, duplicate destinations and missing or non-text fields", () => {
  const template = newHomeworkTemplate("links");
  template.rows[1].fields.push({ id: "group", label: "Parts", color: "", kind: "multipart", parts: [
    { id: "part", kind: "text", label: "Part", color: "" },
    { id: "divider", kind: "constant", label: "Divider", color: "", constantText: " + " },
  ] });
  template.rows.reverse();
  const first = { from: "part", to: "answer", mode: "live" };
  const second = { from: "answer", to: "question", mode: "live" };
  const saved = normalizeCardTemplates([{ ...template, fieldLinks: [
    second, first, { from: "question", to: "part", mode: "once" },
    ...["answer", "sutram", "divider", "group", "unknown", "example"].map(from => ({ from, to: from === "answer" ? "question" : "example", mode: "live" })),
    { from: "part", to: "example", mode: "invalid" }, null,
  ] }])[0];
  assert.deepEqual(saved.fieldLinks, [first, second]);
  const values = { part: { text: "वद्", richText: "<strong>वद्</strong>" } };
  const data = cardTemplateNodeData(saved, values);
  assert.equal(data.cardFieldValues.question.text, "वद्");
  assert.equal(data.cardFieldValues.question.richText, undefined);
  assert.equal(data.cardFieldValues.part.richText, values.part.richText);
  assert.match(data.richText, /data-field-label="question"[^>]*color: #1d4ed8[^>]*>वद्/);
  assert.deepEqual(normalizeCardTemplates([{ ...saved, rows: saved.rows.filter(row => row.id !== "answer_row") }])[0].fieldLinks, undefined);
});

test("one-time copies survive idle saves, then stay independent through edits and explicit clears", () => {
  const template = newHomeworkTemplate("copy");
  template.fieldLinks = [{ from: "answer", to: "question", mode: "once" }];
  const source = (text: string, section?: CardSection): CardSection => ({
    id: "one", extraRows: [], values: { ...section?.values, answer: { text } },
  });
  const draft = syncCardSectionLinks(template, source("व"), false);
  const saved = cardTemplateNodeData(template, {}, [], [draft]).cardSections[0];
  assert.equal(saved.values.question.text, "व");
  const complete = syncCardSectionLinks(template, source("वद्", saved));
  assert.deepEqual(complete.values.question, { text: "वद्" });
  assert.equal(syncCardSectionLinks(template, source("भू", complete)).values.question.text, "वद्");
  complete.values.question = { text: "" };
  assert.equal(syncCardSectionLinks(template, source("भू", complete)).values.question.text, "");
  assert.equal(syncCardSectionLinks(template, source("", draft)).values.question, undefined);
});

test("repeats resolve in their own line while cross-row links refer to the original", () => {
  const template = newHomeworkTemplate("repeats");
  template.fieldLinks = [{ from: "answer", to: "question", mode: "live" }, { from: "answer", to: "example", mode: "live" }];
  const section: CardSection = { id: "one", values: { answer: { text: "one" } }, extraRows: [],
    rowRepeats: [{ id: "copy", rowId: "answer_row", values: { answer: { text: "two" } }, newLine: true }] };
  const linked = syncCardSectionLinks(template, section);
  assert.deepEqual(linked.values.example, { text: "one" });
  assert.deepEqual(linked.values.question, { text: "one" });
  assert.deepEqual(linked.rowRepeats![0].values.example, { text: "two" });
  assert.equal(section.rowRepeats![0].values.example, undefined);
  assert.equal(syncCardSectionLinks(template, linked), linked);
  assert.equal(renderCardSections(template, [section]).text, "one\none one\ntwo two");
  assert.equal(syncCardSectionLinks(template, { ...linked, deletedRowIds: ["answer_row"] }).values.question.text, "");
  template.rows[1].fields[0].copyOnRepeat = false;
  const next = repeatCardSectionRow(template, linked, "answer_row", "", "after", "new", true);
  assert.equal(next.rowRepeats![0].values.example?.text || "", "");
});

test("direct source edits refresh a mirror and its conditional text without losing free text", () => withTemplateDom(parse => {
  const template = newHomeworkTemplate("source");
  template.rows[0].fields.push({ id: "mark", label: "Suffix", kind: "constant", color: "", constantText: "!", constantWhenFieldId: "question" });
  template.fieldLinks = [{ from: "answer", to: "question", mode: "live" }];
  const data = cardTemplateNodeData(template, { answer: { text: "भू" } });
  const body = parse(data.richText).body;
  body.querySelector('[data-field-label="answer"]')!.textContent = "वद्";
  const captured = cardSectionsFromText(template, data.cardSections, body.innerHTML + "<p>extra</p>");
  const rendered = renderCardSections(template, captured);
  assert.equal(captured[0].values.question.text, "वद्");
  assert.match(rendered.text, /वद्!/);
  assert.doesNotMatch(rendered.text, /भू/);
  assert.match(rendered.text, /extra/);
  assert.equal(renderCardTemplate(template, { answer: { text: "" } }).text, "");
}));

test("shared design saves update cells, headers, object fields and ordinary objects, then unlink preserves each answer", () => {
  const template = newHomeworkTemplate("shared");
  const content = (text: string) => ({ template, independent: true as const, sections: [{ id: "one", extraRows: [], values: { answer: { text } } }] });
  const table = createTable(1, 1);
  const id = table.columns[0].id;
  table.showRowLabels = true;
  table.headerTemplates = { [id]: content("head") };
  table.rows[0].templates = { [TABLE_LABEL]: content("label"), [id]: content("cell") };
  const node = { id: "table", type: "table", data: { table }, position: { x: 0, y: 0 } };
  const linked = structuredClone(template);
  linked.fieldLinks = [{ from: "answer", to: "question", mode: "live" }];
  linked.rows[0].fields[0].bold = true;
  assert.equal(templateInstanceCount(node, linked.id), 3);
  const changed = refreshTemplateContent(node, linked, {});
  const updated = readTable(changed.data.table);
  assert.equal(updated.headerTemplates![id].sections[0].values.question.text, "head");
  assert.equal(updated.rows[0].templates![TABLE_LABEL].sections[0].values.question.text, "label");
  assert.equal(updated.rows[0].templates![id].template.rows[0].fields[0].bold, true);
  assert.match(String(changed.data.text), /cell\ncell/);
  const unlinked = readTable(refreshTemplateContent(changed, template, {}).data.table);
  assert.equal(unlinked.rows[0].templates![id].sections[0].values.question.text, "cell");
  assert.equal(table.rows[0].templates[id].sections[0].values.question, undefined);
  const card = { ...node, type: "grammar", data: { rule: "free", fieldTemplates: { rule: content("rule"), topic: content("topic") } } };
  const newCard = refreshTemplateContent(card, linked, {});
  assert.equal(newCard.data.rule, "free");
  assert.equal(readFieldTemplates(newCard.data).topic.sections[0].values.question.text, "topic");
  const shape = { ...node, type: "shape", data: cardTemplateNodeData(template, { answer: { text: "word" } }) };
  assert.match(String(refreshTemplateContent(shape, linked, {}).data.richText), /<strong>word<\/strong>/);
});

test("template paragraph typography survives editor round trips independently of object defaults", () => {
  const template = newHomeworkTemplate("paragraph-basis");
  template.style.fontSize = 15;
  template.style.fontFamily = "Noto Serif Devanagari";
  template.rows[0].collapsible = true;
  const generated = renderCardSections(template, [{ id: "first", values: { question: { text: "Heading" }, answer: { text: "Body" } }, extraRows: [] }]);
  const { document } = parseHTML('<html><body><div id="source"></div><div id="output"></div></body></html>');
  const source = document.getElementById("source")!;
  source.innerHTML = generated.richText;
  const schema = getSchema([StarterKit, ParagraphLayout, TemplateRowCollapse]);
  const doc = ProseMirrorParser.fromSchema(schema).parse(source as unknown as HTMLElement);
  assert.equal(doc.child(0).attrs.templateFontSize, "15px");
  assert.equal(doc.child(1).attrs.templateFontSize, "15px");
  assert.equal(doc.child(1).attrs.paragraphIndent, 2);
  assert.equal(doc.child(0).attrs.firstLineIndent, 0);
  assert.equal(doc.child(1).attrs.firstLineIndent, 0);
  const output = document.getElementById("output")!;
  output.setAttribute("style", "font-size: 60px");
  output.appendChild(DOMSerializer.fromSchema(schema).serializeFragment(doc.content, { document: document as unknown as Document }) as unknown as Node);
  for (const paragraph of Array.from(output.querySelectorAll("p"))) {
    assert.equal(paragraph.style.fontSize, "15px");
    assert.equal(paragraph.style.fontFamily, "Noto Serif Devanagari");
  }
  assert.ok(ProseMirrorParser.fromSchema(schema).parse(output as unknown as HTMLElement).eq(doc));
  source.innerHTML = '<p style="font-size: 60px">Ordinary text</p>';
  assert.equal(ProseMirrorParser.fromSchema(schema).parse(source as unknown as HTMLElement).firstChild!.attrs.templateFontSize, null);
});

test("legacy edited rows recover their template paragraph basis without losing inline edits", () => {
  const template = newHomeworkTemplate("legacy-basis");
  template.style.fontSize = 15;
  const section: CardSection = { id: "first", values: { question: { text: "Heading" } }, extraRows: [] };
  const generated = renderCardSections(template, [section]);
  section.editedText = { baseline: generated.richText, html: generated.richText.replace(/font-size: 15px; font-family: inherit;/g, "").replace("Heading", "<em>Edited heading</em>") };
  const restored = renderCardSections(template, [section]);
  assert.match(restored.richText, /<p[^>]*font-size: 15px; font-family: inherit/);
  assert.match(restored.richText, /<em>Edited heading<\/em>/);
});

test("row and field styles survive persistence and repeated sections without changing answers", () => {
  const template = newHomeworkTemplate("styled");
  Object.assign(template.rows[0], { textAlign: "center", lineSpacing: 1.75 });
  Object.assign(template.rows[0].fields[0], { fontFamily: "Noto Serif Devanagari", fontSize: 28, bold: true, italic: true, underline: true });
  const saved = normalizeCardTemplates(JSON.parse(JSON.stringify([template])))[0];
  assert.deepEqual(saved.rows[0], template.rows[0]);
  const sections = [{ id: "one", values: { question: { text: "Heading" }, answer: { text: "Answer" } }, extraRows: [] }];
  const output = renderCardSections(saved, sections);
  assert.match(output.richText, /text-align: center;[^>]*line-height: 1.75/);
  assert.match(output.richText, /font-size: 28px; font-family: Noto Serif Devanagari/);
  assert.match(output.richText, /<u><em><strong>Heading<\/strong><\/em><\/u>/);
  assert.match(output.richText, /text-align: left;[^>]*line-height: 1.5/);
  assert.equal(output.text, "Heading\nAnswer");
  assert.deepEqual(cardTemplateNodeData(saved, undefined, undefined, sections).cardSections, sections);
  const cleared = structuredClone(saved);
  delete cleared.rows[0].lineSpacing;
  delete cleared.rows[0].fields[0].fontSize;
  delete cleared.rows[0].fields[0].fontFamily;
  const reset = renderCardSections(normalizeCardTemplates([cleared])[0], sections);
  assert.doesNotMatch(reset.richText, /font-size: 28px|font-family: Noto Serif Devanagari|line-height: 1.75/);
});

test("invalid row and field styles normalize safely", () => {
  const template = newHomeworkTemplate("invalid");
  Object.assign(template.rows[0], { textAlign: "invalid", lineSpacing: 99 });
  Object.assign(template.rows[0].fields[0], { fontSize: -20, bold: "false", italic: false });
  const saved = normalizeCardTemplates([template])[0];
  assert.equal(saved.rows[0].textAlign, undefined);
  assert.equal(saved.rows[0].lineSpacing, 4);
  assert.equal(saved.rows[0].fields[0].fontSize, 8);
  assert.equal(saved.rows[0].fields[0].bold, undefined);
});
import { searchSutras, sutraFieldValue } from "../sanskrit/sutra-search";

test("always-visible row constants survive saving and render without answers", () => {
  const template = newHomeworkTemplate("constants");
  template.rows = [{ id: "fixed", indent: 0, fields: [{ id: "label", label: "Label", color: "#000000", kind: "constant", constantText: "Example: ", constantAlways: true }] }];
  const saved = normalizeCardTemplates(JSON.parse(JSON.stringify([template])))[0];
  assert.equal(saved.rows[0].fields[0].constantAlways, true);
  assert.match(renderCardTemplate(saved, {}).text, /Example:/);
  const repeats = insertCardRowRepeat([], "fixed", "", "after", "copy");
  assert.equal(renderCardTemplate(saved, {}, [], repeats).text.split("Example:").length, 3);
  delete saved.rows[0].fields[0].constantAlways;
  assert.equal(renderCardTemplate(saved, {}).text, "");
});

test("repeat can copy formatted linked answers independently while default stays empty", () => {
  const source = { answer: { text: "Answer", href: "https://example.com", richText: "<p><strong>Answer</strong></p>" } };
  const copies = insertCardRowRepeat([], "row", "", "after", "copy", source);
  assert.deepEqual(copies[0].values, source);
  copies[0].values.answer.text = "Edited copy";
  assert.equal(source.answer.text, "Answer");
  const next = insertCardRowRepeat(copies, "row", "copy", "before", "second", copies[0].values);
  assert.equal(next[0].values.answer.text, "Edited copy");
  next[0].values.answer.text = "Second edit";
  assert.equal(copies[0].values.answer.text, "Edited copy");
  assert.deepEqual(insertCardRowRepeat([], "row", "", "after", "blank")[0].values, {});
});

test("card layout renders custom labels, rows, indentation and safe sūtra links", () => {
  const template = newHomeworkTemplate("homework");
  template.rows[0].fields[0].label = "मम प्रश्नः <script>";
  const output = renderCardTemplate(template, {
    question: { text: "First <question>\nSecond line" },
    sutram: { text: "३.४.८९ मेर्निः", href: "https://ashtadhyayi.com/sutraani/3/4/89" },
    example: { text: '<img src=x onerror="alert(1)">' },
  });
  assert.match(output.richText, /padding-left: 2em/);
  assert.match(output.richText, /text-align: left/);
  assert.doesNotMatch(output.richText, /&emsp;/);
  assert.match(output.richText, /First &lt;question&gt;<br>Second line/);
  assert.match(output.richText, /href="https:\/\/ashtadhyayi.com\/sutraani\/3\/4\/89"/);
  assert.ok(!output.richText.includes("<script>"));
  assert.ok(!output.richText.includes("<img"));
  assert.match(output.text, /First <question>/);
});

test("redesign preserves independent field values by ID, including removed fields", () => {
  const template = newHomeworkTemplate("homework");
  const values = { question: { text: "Original question" }, answer: { text: "My answer" } };
  const first = cardTemplateNodeData(template, values);
  assert.equal("fillOpacity" in first, false);
  template.rows[0].fields[0].label = "New label";
  template.rows = template.rows.slice(0, 1);
  const updated = cardTemplateNodeData(template, first.cardFieldValues);
  assert.doesNotMatch(updated.text, /New label/);
  assert.equal(updated.cardTemplateSnapshot.rows[0].fields[0].label, "New label");
  assert.match(updated.richText, /Original question/);
  assert.equal(updated.cardFieldValues.answer.text, "My answer");
  assert.equal(first.cardTemplateSnapshot.rows[0].fields[0].label, "Question");
  const detached = detachCardTemplateData(updated);
  assert.equal(detached.cardTemplateId, undefined);
  assert.equal(detached.richText, updated.richText);
});

test("normalization validates colors, bounds and identities and roundtrips saved cards", () => {
  const template = newHomeworkTemplate("homework");
  assert.deepEqual(normalizeCardTemplates(JSON.parse(JSON.stringify([template]))), [template]);
  const malformed = { ...template, style: { fontSize: Infinity, width: -2, fillColor: 'red; background:url(x)' }, rows: [...template.rows, template.rows[0]] };
  const clean = normalizeCardTemplates([null, {}, malformed, template]);
  assert.equal(clean.length, 1);
  assert.equal(clean[0].rows.length, 3);
  assert.equal(clean[0].style.fontSize, 22);
  assert.equal(clean[0].style.width, 240);
  assert.equal(clean[0].style.fillColor, "#ffffff");
  assert.ok(!renderCardTemplate(template, { sutram: { text: "Unsafe", href: "javascript:alert(1)" } }).richText.includes("javascript:"));
});

test("sūtra lookup accepts both numeral systems, source URLs and words", () => {
  const sutras = [
    { number: "3.4.89", text: "मेर्निः", roman: "mernih" },
    { number: "3.4.8", text: "Example", roman: "example" },
  ];
  for (const query of ["3.4.89", "३.४.८९", "मेर्निः", "merniḥ", "https://ashtadhyayi.com/sutraani/3/4/89"]) {
    assert.equal(searchSutras(sutras, query)[0]?.number, "3.4.89");
  }
  assert.deepEqual(searchSutras(sutras, "nonexistent"), []);
  assert.deepEqual(searchSutras(sutras, ""), []);
  assert.deepEqual(sutraFieldValue(sutras[0]), { text: "मेर्निः ३.४.८९", href: "https://ashtadhyayi.com/sutraani/3/4/89" });
});

test("adjacent fields get a single space unless the author supplied whitespace", () => {
  const template = newHomeworkTemplate("spacing");
  template.rows = [template.rows[1]];
  const compact = renderCardTemplate(template, {
    answer: { text: "A" }, sutram: { text: "B" }, example: { text: "C" },
  });
  assert.equal(compact.text, "A B C");
  assert.equal(renderCardTemplate(template, { answer: { text: "A" }, example: { text: "C" } }).text, "A C");
  assert.equal(renderCardTemplate(template, { example: { text: "C" } }).text, "C");
  assert.doesNotMatch(compact.richText, /&emsp;|&nbsp;|<\/span>\s+<span/);
  const spaced = renderCardTemplate(template, {
    answer: { text: "A  " }, sutram: { text: " | B " }, example: { text: " C" },
  });
  assert.equal(spaced.text, "A   | B  C");
  assert.match(spaced.richText, /white-space: pre-wrap/);
  assert.match(spaced.richText, /A  <\/span><span[^>]*> \| B <\/span><span[^>]*> C/);
});

test("cleared template colors and default font survive saving and inherit at render time", () => {
  const template = newHomeworkTemplate("defaults");
  template.style.textColor = "";
  template.style.fillColor = "";
  template.style.borderColor = "";
  template.style.fontFamily = "Georgia, serif";
  template.style.lineSpacing = 1.75;
  template.rows[0].fields[0].color = "";
  const saved = normalizeCardTemplates(JSON.parse(JSON.stringify([template])))[0];
  assert.deepEqual(saved, template);
  const data = cardTemplateNodeData(saved, { question: { text: "Question" } });
  for (const property of ["textColor", "fillColor", "borderColor", "fontFamily", "lineSpacing", "textPadding", "layoutAutoFill"]) assert.equal(property in data, false);
  assert.match(data.richText, /font-family: Georgia, serif/);
  assert.match(data.richText, /color: inherit/);
  assert.match(data.richText, /line-height: 1.75/);
});

test("card-only rows survive redesign without adding fields to the shared template", () => {
  const template = newHomeworkTemplate("extras");
  template.rows = template.rows.slice(0, 2);
  const data = cardTemplateNodeData(template, { question: { text: "Question" } }, ["My <explanation>\nnext line", ""]);
  assert.match(data.richText, /My &lt;explanation&gt;<br>next line/);
  assert.equal(template.rows.length, 2);
  const saved = JSON.parse(JSON.stringify(data));
  template.rows.reverse();
  const redesigned = cardTemplateNodeData(template, saved.cardFieldValues, saved.cardExtraRows);
  assert.deepEqual(redesigned.cardExtraRows, data.cardExtraRows);
  assert.match(redesigned.text, /My <explanation>\nnext line$/);
  assert.doesNotMatch(cardTemplateNodeData(template).text, /explanation/);
});

test("homework shortcut reopens the saved design including renamed templates and custom rows", () => {
  const template = newHomeworkTemplate("saved-homework");
  template.name = "My custom chart";
  template.style.lineSpacing = 1.75;
  template.rows = [{ id: "custom-row", indent: 3, fields: [{ id: "custom-field", label: "Notes", color: "", kind: "text" }] }];
  const saved = normalizeCardTemplates(JSON.parse(JSON.stringify([template])));
  assert.deepEqual(savedHomeworkTemplate(saved), template);
  const copy = { ...structuredClone(template), id: "copy" };
  assert.equal(savedHomeworkTemplate([...saved, copy], template.id)?.id, template.id);
  assert.equal(savedHomeworkTemplate([...saved, copy])?.id, copy.id);
  assert.equal(savedHomeworkTemplate([]), undefined);
});

test("homework shortcut recognizes previously saved starters without confusing custom templates", () => {
  const legacy = newHomeworkTemplate("legacy");
  delete legacy.starter;
  legacy.name = "Renamed homework";
  legacy.style.lineSpacing = 1.75;
  const custom = { ...structuredClone(legacy), id: "custom", rows: [{ id: "my-row", indent: 0, fields: [{ id: "my-field", label: "My label", color: "", kind: "text" as const }] }] };
  assert.equal(savedHomeworkTemplate([legacy, custom])?.id, legacy.id);
  assert.equal(savedHomeworkTemplate([custom]), undefined);
});

test("existing cards become one section without losing values or extra rows", () => {
  const legacy = { cardFieldValues: { question: { text: "Existing question" } }, cardExtraRows: ["My explanation"] };
  const sections = cardSections(legacy);
  assert.deepEqual(sections, [{ id: "first", values: legacy.cardFieldValues, extraRows: legacy.cardExtraRows }]);
  sections[0].values.question.text = "Edited";
  sections[0].extraRows.push("Another row");
  assert.equal(legacy.cardFieldValues.question.text, "Existing question");
  assert.equal(legacy.cardExtraRows.length, 1);
});

test("repeated sections retain independent answers, links and extra rows after reload and redesign", () => {
  const template = newHomeworkTemplate("repeat");
  template.style.lineSpacing = 1.75;
  const sections = [
    { id: "one", values: { question: { text: "First question" }, sutram: { text: "First sutra", href: "https://example.com/one" } }, extraRows: ["First extra <row>"] },
    { id: "two", values: { question: { text: "Second question" }, sutram: { text: "Second sutra", href: "https://example.com/two" } }, extraRows: ["Second extra row"] },
  ];
  const data = cardTemplateNodeData(template, undefined, undefined, sections);
  assert.match(data.richText, /First question[\s\S]*First extra &lt;row&gt;[\s\S]*Second question[\s\S]*Second extra row/);
  assert.match(data.richText, /href="https:\/\/example.com\/one"/);
  assert.match(data.richText, /href="https:\/\/example.com\/two"/);
  assert.match(data.richText, /line-height: 1.75/);
  const restored = cardSections(JSON.parse(JSON.stringify(data)));
  assert.deepEqual(restored, sections);
  template.rows.reverse();
  template.rows.flatMap(row => row.fields).find(field => field.id === "question")!.color = "#ff0000";
  const redesigned = cardTemplateNodeData(template, undefined, undefined, restored);
  assert.deepEqual(redesigned.cardSections, sections);
  assert.equal((redesigned.richText.match(/color: #ff0000/g) ?? []).length, 2);
  const detached = detachCardTemplateData(redesigned);
  assert.equal(detached.cardSections, undefined);
  assert.equal(detached.richText, redesigned.richText);
});

test("new sections start blank and rendering does not print section headings or field labels", () => {
  const template = newHomeworkTemplate("blank");
  const sections: CardSection[] = [{ id: "one", values: { question: { text: "Keep this answer" } }, extraRows: [] }, { id: "two", values: {}, extraRows: [] }];
  const output = renderCardSections(template, sections);
  assert.equal(output.text.match(/Keep this answer/g)?.length, 1);
  assert.doesNotMatch(output.text, /Section|Question|Answer|\.\.\./);
  assert.equal(cardTemplateNodeData(template).cardSections.length, 1);
  assert.deepEqual(cardTemplateNodeData(template).cardSections[0].values, {});
});


test("extra lines in a section without filled template fields stay independent through capture and reload", () => withTemplateDom(parse => {
  const template = newHomeworkTemplate("extra");
  const sections: CardSection[] = [
    { id: "one", values: { answer: { text: "First" } }, extraRows: ["A"] },
    { id: 'two"and&more', values: {}, extraRows: ["", "भू\nपठ्"] },
  ];
  const { richText } = renderCardSections(template, sections);
  const mark = parse(richText).body.querySelectorAll<HTMLElement>("[data-field-instance]")[2];
  assert.deepEqual(JSON.parse(mark.dataset.fieldInstance!), [sections[1].id, "", extraRowFieldId(1)]);
  assert.equal(extraRowIndex(extraRowFieldId(1)), 1);
  assert.equal(extraRowIndex("answer"), undefined);
  assert.equal(extraRowIndex("@extra:1.5"), undefined);
  const saved = cardSectionsFromText(template, sections, richText.replace("पठ्", "वद्"));
  assert.deepEqual(saved[1].extraRows, ["", "भू\nवद्"]);
  assert.doesNotMatch(saved[0].editedText!.html, /वद्/);
  assert.match(saved[1].editedText!.html, /वद्/);
  const restored = cardSections(JSON.parse(JSON.stringify(cardTemplateNodeData(template, {}, [], saved))));
  restored[1].extraRows[1] = "गम्";
  restored[1].values.answer = { text: "Second" };
  const result = renderCardSections(template, restored);
  assert.match(result.text, /First[\s\S]*A[\s\S]*Second[\s\S]*गम्/);
  assert.doesNotMatch(result.text, /भू|वद्|पठ्/);
  assert.deepEqual(sections[1].extraRows, ["", "भू\nपठ्"]);
}));

test("laid-out legacy sections keep each extra line once and can add another", () => withTemplateDom(() => {
  const template = newHomeworkTemplate("legacy-extra");
  const section: CardSection = { id: "two", values: { question: { text: "Question" } }, extraRows: ["First note"] };
  const legacy = renderCardSections(template, [section]).richText.replace(/ data-field-instance="[^"]*@extra:[^"]*"/g, "");
  section.editedText = { html: legacy + "<p>Free text</p>", baseline: legacy };
  const upgraded = renderCardSections(template, [section]);
  assert.equal(upgraded.text.match(/First note/g)?.length, 1);
  assert.match(upgraded.richText, /@extra:0/);
  section.extraRows = [""];
  assert.doesNotMatch(renderCardSections(template, [section]).text, /First note/);
  section.extraRows = ["Updated note", "New note"];
  const updated = renderCardSections(template, [section]);
  assert.match(updated.text, /Question[\s\S]*Updated note[\s\S]*New note[\s\S]*Free text/);
  assert.doesNotMatch(updated.text, /First note/);
}));

test("row repeats keep independent answers and shared design through persistence", () => {
  const template = newHomeworkTemplate("repeat-test");
  const original = structuredClone(template);
  const sections: CardSection[] = [{ id: "first", values: { answer: { text: "Original" }, explanation: { text: "Last" } }, extraRows: [], rowRepeats: [
    { id: "a", rowId: "answer_row", values: { answer: { text: "Repeat A" }, sutram: { text: "Reference", href: "https://example.com/a" } } },
    { id: "b", rowId: "answer_row", values: { answer: { text: "Repeat B" }, example: { text: "<example>" } } },
    { id: "c", rowId: "question_row", values: { question: { text: "Repeated question" } } },
  ] }];
  const data = cardTemplateNodeData(template, undefined, undefined, sections);
  const restored = cardSections(JSON.parse(JSON.stringify(data)));
  assert.deepEqual(restored, sections);
  assert.deepEqual(template, original);
  assert.equal(data.text, "Repeated question\nOriginalRepeat A ReferenceRepeat B <example>\nLast");
  assert.match(data.richText, /href="https:\/\/example.com\/a"/);
  assert.ok(data.richText.includes("&lt;example&gt;"));
  assert.equal((data.richText.match(/data-field-label="answer"/g) ?? []).length, 3);
  template.rows[1].indent = 3;
  template.rows[1].fields[0].color = "#123456";
  const updated = renderCardSections(template, restored);
  assert.equal((updated.richText.match(/padding-left: 3em/g) ?? []).length, 1);
  assert.equal((updated.richText.match(/color: #123456/g) ?? []).length, 3);
  restored[0].rowRepeats![0].values.answer.text = "Changed copy";
  assert.equal(sections[0].rowRepeats![0].values.answer.text, "Repeat A");
  assert.equal(restored[0].values.answer.text, "Original");
  assert.equal(cardTemplateNodeData(template).cardSections[0].rowRepeats, undefined);
});


test("repeat before and after place blank copies beside originals and copies", () => {
  const template = newHomeworkTemplate("positions");
  const values = { answer: { text: "Original" } };
  let repeats = insertCardRowRepeat([], "answer_row", "", "after", "a");
  repeats[0].values = { answer: { text: "First copy" } };
  repeats = insertCardRowRepeat(repeats, "answer_row", "", "before", "b");
  repeats = insertCardRowRepeat(repeats, "answer_row", "b", "before", "c");
  repeats = insertCardRowRepeat(repeats, "answer_row", "b", "after", "d");
  repeats = insertCardRowRepeat(repeats, "answer_row", "a", "before", "e");
  repeats = insertCardRowRepeat(repeats, "answer_row", "a", "after", "f");
  repeats = insertCardRowRepeat(repeats, "answer_row", "", "after", "g");
  repeats = insertCardRowRepeat(repeats, "answer_row", "", "before", "h");
  const ids = (items: typeof repeats) => expandedCardRows(template, values, items).filter(item => item.row.id === "answer_row").map(item => item.repeatId || "original");
  assert.deepEqual(ids(repeats), ["c", "b", "d", "h", "original", "g", "e", "a", "f"]);
  assert.deepEqual(repeats.find(item => item.id === "f")!.values, {});
  assert.equal(repeats.find(item => item.id === "a")!.values.answer.text, "First copy");
  const restored = cardSections(JSON.parse(JSON.stringify(cardTemplateNodeData(template, undefined, undefined, [{ id: "first", values, extraRows: [], rowRepeats: repeats }]))));
  assert.deepEqual(ids(restored[0].rowRepeats!), ids(repeats));
  // Copies do not depend on an anchor that may later be removed.
  assert.deepEqual(ids(repeats.filter(item => item.id !== "b")), ["c", "d", "h", "original", "g", "e", "a", "f"]);
  assert.deepEqual(ids([{ id: "legacy", rowId: "answer_row", values: {} }]), ["original", "legacy"]);
});


test("repeated fields flow inline and preserve only authored whitespace and line breaks", () => {
  const template = newHomeworkTemplate("inline");
  const values = { answer: { text: "Original " } };
  const repeats = [
    { id: "before", rowId: "answer_row", position: "before" as const, values: { answer: { text: "Before " } } },
    { id: "after", rowId: "answer_row", values: { answer: { text: "After" } } },
  ];
  const inline = renderCardTemplate(template, values, [], repeats);
  assert.equal(inline.text, "Before Original After");
  assert.equal((inline.richText.match(/<p /g) ?? []).length, 1);
  assert.ok(!inline.richText.includes("<br>"));
  repeats[1].values.answer.text = "\nAfter\nAnother line";
  const multiline = renderCardTemplate(template, values, [], repeats);
  assert.equal(multiline.text, "Before Original \nAfter\nAnother line");
  assert.equal((multiline.richText.match(/<br>/g) ?? []).length, 2);
  assert.equal((multiline.richText.match(/<p /g) ?? []).length, 1);
});


test("field placement preserves IDs, values and styles across rows and new rows", () => {
  const template = newHomeworkTemplate("move");
  const original = structuredClone(template.rows);
  let rows = placeTemplateField(template.rows, "example", "answer_row", "answer");
  assert.deepEqual(rows[1].fields.map(f => f.id), ["example", "answer", "sutram"]);
  rows = placeTemplateField(rows, "question", "answer_row", "sutram");
  assert.deepEqual(rows.map(r => r.id), ["answer_row", "explanation_row"]);
  assert.deepEqual(rows[0].fields.map(f => f.id), ["example", "answer", "question", "sutram"]);
  rows = placeTemplateField([{ id: "new", indent: 2, fields: [] }, ...rows], "sutram", "new");
  assert.equal(rows[0].fields[0].kind, "sutra");
  assert.equal(rows[0].fields[0].color, original[1].fields[1].color);
  const output = renderCardTemplate({ ...template, rows }, { sutram: { text: "Saved reference", href: "https://example.com" }, question: { text: "Saved question" } });
  assert.ok(output.text.startsWith("Saved reference\n"));
  assert.ok(output.text.includes("Saved question"));
  assert.deepEqual(template.rows, original);
  assert.equal(placeTemplateField(rows, "sutram", "missing"), rows);
  assert.equal(placeTemplateField(rows, "sutram", "new", "sutram"), rows);
});


test("optional empty rows and sections leave no gaps but keep their saved fields", () => {
  const template = newHomeworkTemplate("optional");
  const values = { question: { text: "Question" }, answer: { text: "  \n " }, explanation: { text: "Explanation\nsecond line" } };
  const sections: CardSection[] = [
    { id: "empty", values: {}, extraRows: [" ", "\n"] },
    { id: "filled", values, extraRows: ["", "  "] },
    { id: "empty-last", values: {}, extraRows: [] },
  ];
  const data = cardTemplateNodeData(template, undefined, undefined, sections);
  assert.equal(data.text, "Question\nExplanation\nsecond line");
  assert.equal((data.richText.match(/<p /g) ?? []).length, 2);
  assert.equal((data.richText.match(/<br>/g) ?? []).length, 1);
  assert.deepEqual(cardSections(JSON.parse(JSON.stringify(data))), sections);
  assert.equal(renderCardTemplate(template).richText, "");
  const repeated = renderCardTemplate(template, {}, [], [{ id: "repeat", rowId: "answer_row", values: { answer: { text: "Only repeat filled" } } }]);
  assert.equal(repeated.text, "Only repeat filled");
  assert.equal((repeated.richText.match(/<p /g) ?? []).length, 1);
});


test("conditional constants follow populated inputs in each repeat, with safe styling and persistence", () => {
  const template = newHomeworkTemplate("constants");
  template.rows = [{ id: "step", indent: 0, fields: [
    { id: "arrow", label: "Arrow", kind: "constant", constantText: "→ ", color: "" },
    { id: "root", label: "Root", kind: "text", color: "" },
    { id: "plus", label: "Plus", kind: "constant", constantText: " + ", constantWhenFieldId: "ending", color: "#ff0000", bold: true },
    { id: "ending", label: "Ending", kind: "text", color: "" },
    { id: "open", label: "Open", kind: "constant", constantText: " [", constantWhenFieldId: "sutra", color: "" },
    { id: "sutra", label: "Sutra", kind: "sutra", color: "" },
    { id: "close", label: "Close", kind: "constant", constantText: "]", constantWhenFieldId: "sutra", color: "" },
  ] }];
  const saved = normalizeCardTemplates(JSON.parse(JSON.stringify([template])))[0];
  assert.deepEqual(saved, template);
  assert.equal(renderCardTemplate(saved, {}).text, "");
  assert.equal(renderCardTemplate(saved, { root: { text: "भू" }, plus: { text: "stale" }, sutra: { text: "  " } }).text, "→ भू  ");
  const values = { root: { text: "भू" }, ending: { text: "तिप्" }, sutra: { text: "३.४.७८", href: "https://ashtadhyayi.com/sutraani/3/4/78" } };
  const output = renderCardTemplate(saved, values);
  assert.equal(output.text, "→ भू + तिप् [३.४.७८]");
  assert.match(output.richText, /<strong> \+ <\/strong>/);
  assert.match(output.richText, /href="https:/);
  const repeated = renderCardTemplate(saved, values, [], [{ id: "again", rowId: "step", values: { root: { text: "भवति" } } }]);
  assert.equal(repeated.text, "→ भू + तिप् [३.४.७८]→ भवति");
  saved.rows[0].fields.find(field => field.id === "open")!.constantText = '<script>&"';
  assert.match(renderCardTemplate(saved, values).richText, /&lt;script&gt;&amp;&quot;/);
  saved.rows[0].fields = saved.rows[0].fields.filter(field => field.id !== "sutra");
  assert.equal(renderCardTemplate(saved, values).text, "→ भू + तिप्");
  assert.equal(renderCardTemplate(saved, {}, [], [{ id: "empty", rowId: "step", values: {} }]).richText, "");
});


test("multi-part fields scope constants to their own values and retain typed parts across save and repeats", () => {
  const template = newHomeworkTemplate("parts");
  template.rows = [{ id: "row", indent: 0, fields: [
    { id: "root", label: "Root", kind: "text", color: "" },
    { id: "endingGroup", label: "Ending group", kind: "multipart", color: "#ff0000", parts: [
      { id: "plus", label: "Plus", kind: "constant", constantText: " + ", color: "" },
      { id: "ending", label: "Ending", kind: "text", color: "", bold: true },
    ] },
    { id: "reference", label: "Reference", kind: "multipart", color: "", parts: [
      { id: "open", label: "Open", kind: "constant", constantText: " [", color: "" },
      { id: "sutra", label: "Sutra", kind: "sutra", color: "#0000ff" },
      { id: "close", label: "Close", kind: "constant", constantText: "]", color: "" },
    ] },
  ] }];
  const saved = normalizeCardTemplates(JSON.parse(JSON.stringify([template])))[0];
  assert.deepEqual(saved, template);
  const root = { root: { text: "भू" } };
  assert.equal(renderCardTemplate(saved, root).text, "भू");
  const reference = { ...root, sutra: { text: "सूत्रम्", href: "https://example.com" } };
  assert.equal(renderCardTemplate(saved, reference).text, "भू [सूत्रम्]");
  const filled = { ...reference, ending: { text: "तिप्" } };
  const rendered = renderCardTemplate(saved, filled);
  assert.equal(rendered.text, "भू + तिप् [सूत्रम्]");
  assert.match(rendered.richText, /color: #ff0000/);
  assert.match(rendered.richText, /<strong>तिप्<\/strong>/);
  assert.match(rendered.richText, /href="https:\/\/example.com\/"/);
  assert.equal(renderCardTemplate(saved, {}).richText, "");
  assert.equal(renderCardTemplate(saved, filled, [], [{ id: "copy", rowId: "row", values: root }]).text, "भू + तिप् [सूत्रम्]भू");
  saved.rows[0].fields[1].parts!.reverse();
  assert.equal(renderCardTemplate(saved, filled).text, "भू तिप् +  [सूत्रम्]");
});


test("new repeated rows automatically separate before and after without blank empty copies", () => {
  const template = newHomeworkTemplate("new-lines");
  let repeats = insertCardRowRepeat([], "answer_row", "", "after", "after");
  repeats = insertCardRowRepeat(repeats, "answer_row", "", "before", "before");
  repeats.find(row => row.id === "before")!.values = { answer: { text: "Before" } };
  repeats.find(row => row.id === "after")!.values = { answer: { text: "After" } };
  repeats = insertCardRowRepeat(repeats, "answer_row", "after", "after", "empty");
  const sections = cardSections(JSON.parse(JSON.stringify({cardSections:[{id:"one", values:{answer:{text:"Original"}}, extraRows:[], rowRepeats:repeats}]})));
  assert.ok(sections[0].rowRepeats!.every(row => row.newLine));
  const result = renderCardTemplate(template, sections[0].values, [], sections[0].rowRepeats);
  assert.equal(result.text, "Before\nOriginal\nAfter");
  assert.equal((result.richText.match(/<p /g) ?? []).length,3);
  assert.match(result.richText,/padding-left: 2em/);
});


test("value formatting stays local and survives saving without changing the template", () => {
  const template = newHomeworkTemplate("local");
  const before = structuredClone(template);
  const sections: CardSection[] = [{ id: "first", values: { question: { text: "भू गम्", richText: 'भू <strong><span style="color: #cc2299">गम्</span></strong>' } }, extraRows: [] }];
  const saved = cardSections({ cardSections: JSON.parse(JSON.stringify(sections)) });
  const result = renderCardSections(template, saved);
  assert.match(result.richText, /<strong>/);
  assert.match(result.richText, /#cc2299/);
  assert.deepEqual(template, before);
  assert.equal(result.text, "भू गम्");
});

test("explicit false part styling survives normalization instead of inheriting bold", () => {
  const template = newHomeworkTemplate("parts");
  template.rows[0].fields = [{ id: "group", label: "Group", kind: "multipart", color: "", bold: true, parts: [{ id: "plain", label: "Plain", kind: "text", color: "", bold: false }] }];
  const saved = normalizeCardTemplates([template])[0];
  assert.equal(saved.rows[0].fields[0].parts![0].bold, false);
  assert.doesNotMatch(renderCardTemplate(saved, { plain: { text: "plain" } }).richText, /<strong>/);
});


test("local line spacing stays within the row while template alignment wins", () => {
  const template = newHomeworkTemplate("paragraphs");
  const result = renderCardTemplate(template, { question: { text: "Question", paragraphStyle: "text-align: center; line-height: 2" }, answer: { text: "Answer" } });
  const paragraphs = result.richText.match(/<p[^>]*>/g)!;
  assert.match(paragraphs[0], /text-align: left/);
  assert.match(paragraphs[0], /line-height: 2/);
  assert.doesNotMatch(paragraphs[1], /text-align: center|line-height: 2/);
});


test("extended field and part typography survives normalization and rendering", () => {
  const template = newHomeworkTemplate("marks");
  template.rows[0].fields = [{ id: "group", label: "Group", kind: "multipart", color: "", strike: true, highlightColor: "#ffee00", parts: [{ id: "part", label: "Part", kind: "text", color: "", superscript: true }] }];
  const saved = normalizeCardTemplates(JSON.parse(JSON.stringify([template])))[0];
  const result = renderCardTemplate(saved, { part: { text: "Text" } });
  assert.match(result.richText, /<sup><s>Text<\/s><\/sup>/);
  assert.match(result.richText, /background-color: #ffee00/);
  assert.equal(saved.rows[0].fields[0].parts![0].superscript, true);
});


test("collapsible row design survives persistence and rejects invalid parent links", () => {
  const template = newHomeworkTemplate("collapse");
  template.rows[0].collapsible = true;
  template.rows[0].collapsedByDefault = true;
  template.rows[1].collapseParentId = template.rows[0].id;
  template.rows[2].collapseParentId = template.rows[2].id;
  const saved = normalizeCardTemplates(JSON.parse(JSON.stringify([template])))[0];
  assert.equal(saved.rows[0].collapsedByDefault, true);
  assert.equal(saved.rows[1].collapseParentId, saved.rows[0].id);
  assert.equal(saved.rows[2].collapseParentId, undefined);
  const rendered = renderCardSections(saved, [{ id: "a", values: { question: { text: "भवति" }, answer: { text: "भू + तिप्" } }, extraRows: [] }, { id: "b", values: { question: { text: "भवतः" }, answer: { text: "भू + तस्" } }, extraRows: [] }]);
  assert.match(rendered.richText, /data-template-collapsed="true"/);
  assert.match(rendered.richText, /data-template-parent="\[&quot;a&quot;/);
  assert.match(rendered.richText, /data-template-parent="\[&quot;b&quot;/);
  assert.ok(rendered.text.includes("भू + तिप्"));
});

test("row visibility follows only its own ancestors and does not hide orphaned rows", () => {
  const rows = [
    { key: "a", collapsible: true, collapsed: true },
    { key: "b", parent: "a", collapsible: true, collapsed: false },
    { key: "c", parent: "b", collapsible: false, collapsed: false },
    { key: "other", collapsible: true, collapsed: false },
    { key: "other-child", parent: "other", collapsible: false, collapsed: false },
    { key: "orphan", parent: "missing", collapsible: false, collapsed: false },
  ];
  assert.deepEqual([...hiddenTemplateRows(rows)], ["b", "c"]);
  rows[0].collapsed = false;
  assert.equal(hiddenTemplateRows(rows).size, 0);
});


test("clearing values preserves template structure and removes rich text, links and manual edits", () => {
  const template = newHomeworkTemplate("clear");
  const original: CardSection[] = [{ id: "one", values: { question: { text: "Question", richText: "<b>Question</b>" }, answer: { text: "Answer", href: "https://example.com" } }, extraRows: ["My note"], editedText: { html: "<p>Manual text</p>", baseline: "<p>Question</p>" }, rowRepeats: [{ id: "repeat", rowId: template.rows[0].id, newLine: true, position: "after", values: { question: { text: "Repeated question" } } }] }, { id: "two", values: { question: { text: "Second section" } }, extraRows: [] }];
  const snapshot = structuredClone(original);
  const cleared = clearTemplateValues(original);
  assert.deepEqual(original, snapshot, "source/undo data is not mutated");
  assert.deepEqual(cleared.map(section => section.id), ["one", "two"]);
  assert.deepEqual(cleared[0].rowRepeats, [{ ...original[0].rowRepeats![0], values: {} }]);
  assert.deepEqual(cleared[0].extraRows, [""]);
  assert.equal(renderCardSections(template, cleared).text, "");
  assert.equal(cleared[0].editedText, undefined);
  const data = cardTemplateNodeData(template, undefined, undefined, cleared);
  assert.equal(data.cardTemplateId, template.id);
  assert.deepEqual(data.cardTemplateSnapshot, template);
});

test("template alignment and indent override stale instance layout without losing edits", () => {
  const template = newHomeworkTemplate("layout");
  template.rows[0].textAlign = "center";
  template.rows[0].indent = 0;
  const sections: CardSection[] = [{ id: "first", values: { question: { text: "Heading", paragraphStyle: "text-align: left; padding-left: 4em; text-indent: 2em; line-height: 2" }, answer: { text: "Body", paragraphStyle: "padding-left: 0em; text-align: right" } }, extraRows: [] }];
  const generated = renderCardSections(template, sections);
  assert.match(generated.richText, /text-align: center/);
  assert.doesNotMatch(generated.richText, /padding-left: 4em|text-indent: 2em|text-align: right/);
  sections[0].editedText = { baseline: generated.richText, html: generated.richText.replace('text-align: center', 'text-align: left').replace('padding-left: 0em', 'padding-left: 5em; text-indent: 3em').replace('Heading', '<strong>Edited heading</strong>') };
  const result = renderCardSections(template, sections);
  assert.ok(result.richText.includes("<strong>Edited heading</strong>"));
  assert.match(result.richText, /text-align: center; padding-left: 0em; text-indent: 0em/);
  assert.doesNotMatch(result.richText, /padding-left: 5em|text-indent: 3em/);
  assert.match(result.richText, /padding-left: 2em/);
  assert.match(result.richText, /line-height: 2/);
});

test("repeat respects per-field and per-part copy settings after persistence", () => {
  const template = newHomeworkTemplate("selective");
  template.rows = [{id:"r",indent:0,fields:[
    {id:"dhatu",label:"Dhatu",kind:"text",color:"",copyOnRepeat:true},
    {id:"group",label:"Group",kind:"multipart",color:"",parts:[
      {id:"pratyaya",label:"Pratyaya",kind:"text",color:""},
      {id:"sutra",label:"Sutra",kind:"sutra",color:"",copyOnRepeat:false},
      {id:"bracket",label:"Bracket",kind:"constant",color:"",constantText:"[",constantWhenFieldId:"sutra"}]},
    {id:"explanation",label:"Explanation",kind:"multiline",color:"",copyOnRepeat:false}]}];
  const saved = normalizeCardTemplates(JSON.parse(JSON.stringify([template])))[0];
  assert.equal(saved.rows[0].fields[1].parts![1].copyOnRepeat,false);
  const section: CardSection = {id:"s",extraRows:[],values:{dhatu:{text:"root",richText:"<strong>root</strong>"},pratyaya:{text:"suffix"},sutra:{text:"rule",href:"https://example.com"},explanation:{text:"explanation"}}};
  const repeated = repeatCardSectionRow(saved,section,"r","","after","copy",true);
  assert.deepEqual(repeated.rowRepeats![0].values,{dhatu:section.values.dhatu,pratyaya:section.values.pratyaya});
  const again = repeatCardSectionRow(saved,repeated,"r","copy","before","again",true);
  assert.deepEqual(again.rowRepeats!.find(row=>row.id==="again")!.values,repeated.rowRepeats![0].values);
  repeated.rowRepeats![0].values.dhatu.text="independent";
  assert.equal(section.values.dhatu.text,"root");
  assert.deepEqual(repeatCardSectionRow(saved,section,"r","","after","blank",false).rowRepeats![0].values,{});
});


test("removing an object template clears its content and metadata but preserves its container", () => {
  const template = newHomeworkTemplate("remove-object");
  const data = { ...cardTemplateNodeData(template, { question: { text: "Answer" } }), freeCardLayout: true, fillColor: "#112233", shapeType: "rounded", custom: { keep: true } };
  const removed = removeAppliedTemplateData(data);
  assert.equal(removed.cardTemplateId, undefined);
  assert.equal(removed.cardTemplateSnapshot, undefined);
  assert.equal(removed.cardSections, undefined);
  assert.equal(removed.freeCardLayout, undefined);
  assert.equal(removed.text, ""); assert.equal(removed.richText, "");
  assert.equal(removed.fillColor, "#112233"); assert.equal(removed.shapeType, "rounded");
  assert.deepEqual(removed.custom, { keep: true });
  assert.equal(data.cardTemplateId, template.id);
  assert.equal(removeAppliedTemplateData(removed), removed);
});

test("typing defaults are not paragraph overrides, but intentional formatting is", () => {
  assert.equal(valueParagraphOverrides("text-align: left; padding-left: 0em; text-indent: 0px; tab-size: 4"), "");
  assert.equal(valueParagraphOverrides("line-height: 1.5; padding-left: 0em", "line-height: 1.5; padding-left: 0px"), "");
  assert.equal(valueParagraphOverrides("line-height: 2; padding-left: 3em", "line-height: 1.5"), "line-height: 2; padding-left: 3em");
});

function withTemplateDom(run: (parse: (html: string) => Document) => void) {
  const previous = globalThis.DOMParser;
  const parse = (html: string) => parseHTML(`<html><head></head><body>${html}</body></html>`).document as unknown as Document;
  globalThis.DOMParser = class {
    parseFromString(html: string) { return parse(html); }
  } as unknown as typeof DOMParser;
  try { run(parse); }
  finally {
    if (previous) globalThis.DOMParser = previous;
    else delete (globalThis as { DOMParser?: typeof DOMParser }).DOMParser;
  }
}

test("retyping an empty field inherits template fonts, marks and row layout without local overrides", () => withTemplateDom(() => {
  const template = newHomeworkTemplate("retype");
  Object.assign(template.rows[0], { indent: 2, lineSpacing: 1.75, textAlign: "center" });
  Object.assign(template.rows[0].fields[0], { fontFamily: "Noto Serif Devanagari", fontSize: 28, bold: true, italic: true, underline: true });
  const empty: CardSection[] = [{ id: "first", values: { question: { text: "" } }, extraRows: [] }];
  const typed = renderCardTemplate(template, { question: { text: "भवति" } }).richText;
  const captured = cardSectionsFromText(template, empty, typed);
  const value = captured[0].values.question;
  assert.equal(value.text, "भवति");
  assert.doesNotMatch(value.richText ?? "", /style=|<(strong|em|u)\b/);
  assert.equal(value.paragraphStyle, undefined);
  assert.deepEqual(empty[0].values, { question: { text: "" } });
  // Later template changes still govern this value; typing did not freeze its size.
  template.rows[0].fields[0].fontSize = 32;
  assert.match(renderCardSections(template, captured).richText, /font-size: 32px/);
}));

test("new text in an empty repeated field retains its section identity and no inherited style overrides", () => withTemplateDom(() => {
  const template = newHomeworkTemplate("repeat-typing");
  const before: CardSection[] = [
    { id: "one", values: { answer: { text: "first answer" } }, extraRows: [], rowRepeats: [{ id: "copy", rowId: "answer_row", newLine: true, values: {} }] },
    { id: "two", values: { answer: { text: "other section" } }, extraRows: [] },
  ];
  const visible = structuredClone(before);
  visible[0].rowRepeats![0].values.answer = { text: "प्रत्ययः" };
  const captured = cardSectionsFromText(template, before, renderCardSections(template, visible).richText);
  assert.equal(captured[0].values.answer.text, "first answer");
  assert.equal(captured[1].values.answer.text, "other section");
  const repeated = captured[0].rowRepeats![0].values.answer;
  assert.equal(repeated.text, "प्रत्ययः");
  assert.doesNotMatch(repeated.richText ?? "", /style=/);
  assert.equal(repeated.paragraphStyle, undefined);
  assert.equal(captured[0].values.question, undefined);
}));

test("intentional formatting on a newly typed field is preserved while inherited defaults are removed", () => withTemplateDom(parse => {
  const template = newHomeworkTemplate("local-format");
  const body = parse(renderCardTemplate(template, { question: { text: "धातुः" } }).richText).body;
  const field = body.querySelector<HTMLElement>("[data-field-instance]")!;
  field.style.fontSize = "40px";
  field.innerHTML = "<strong>धातुः</strong>";
  field.closest("p")!.style.lineHeight = "2";
  const captured = cardSectionsFromText(template, [{ id: "first", values: {}, extraRows: [] }], body.innerHTML);
  const value = captured[0].values.question;
  assert.equal(value.text, "धातुः");
  assert.match(value.richText ?? "", /font-size:\s*40px/);
  assert.match(value.richText ?? "", /<strong>/);
  assert.doesNotMatch(value.richText ?? "", /color:/);
  assert.equal(value.paragraphStyle, "line-height: 2");
}));

test("long repeated cards index field identities once while retaining edits and deleted rows", () => withTemplateDom(parse => {
  const template = newHomeworkTemplate("long-card");
  const values = (index: number) => ({ answer: { text: `भवति ${index}` }, sutram: { text: "हलन्त्यम्", href: "https://example.com/sutra" }, example: { text: "उपदेशे अन्त्यं व्यञ्जनम्" } });
  const sections: CardSection[] = [{ id: "one", values: values(0), extraRows: [], rowRepeats: Array.from({ length: 79 }, (_, index) => ({ id: `repeat${index}`, rowId: "answer_row", newLine: true, values: values(index + 1) })) }];
  const body = parse(renderCardSections(template, sections).richText).body;
  const fields = Array.from(body.querySelectorAll<HTMLElement>("[data-field-instance]"));
  const field = (repeat: string, id: string) => fields.find(span => span.dataset.fieldInstance === JSON.stringify(["one", repeat, id]))!;
  field("repeat20", "answer").innerHTML = "<strong>भवतः</strong>";
  field("repeat20", "answer").style.fontSize = "34px";
  field("repeat50", "answer").closest("p")!.remove();
  const source = body.innerHTML;
  let documentScans = 0;
  globalThis.DOMParser = class {
    parseFromString(html: string) {
      const document = parse(html);
      const query = document.body.querySelectorAll.bind(document.body);
      document.body.querySelectorAll = ((selector: string) => {
        if (selector === "[data-field-instance]") documentScans++;
        return query(selector);
      }) as typeof document.body.querySelectorAll;
      return document;
    }
  } as unknown as typeof DOMParser;
  const captured = cardSectionsFromText(template, sections, source);
  assert.ok(documentScans <= 8, `one edit must not rescan the whole card per field (${documentScans} scans)`);
  assert.equal(captured[0].rowRepeats![20].values.answer.text, "भवतः");
  assert.match(captured[0].rowRepeats![20].values.answer.richText!, /<strong>भवतः<\/strong>/);
  assert.match(captured[0].rowRepeats![20].values.answer.richText!, /font-size:\s*34px/);
  assert.ok(captured[0].deletedRowIds?.includes("repeat50"));
  assert.equal(captured[0].rowRepeats![21].values.answer.text, "भवति 22");
  assert.equal(captured[0].rowRepeats![21].values.sutram.href, "https://example.com/sutra");
  assert.equal(sections[0].rowRepeats![20].values.answer.text, "भवति 21", "capture does not mutate prior history");
}));

test("plain formatted values skip decoration parsing while nested spans keep identity and defaults", () => withTemplateDom(parse => {
  const attributes = { "data-field-instance": '["one","","answer"]', "data-field-label": "answer" };
  const style = "color: #166534; font-size: 22px; font-family: Noto Serif Devanagari";
  let parses = 0;
  globalThis.DOMParser = class { parseFromString(html: string) { parses++; return parse(html); } } as unknown as typeof DOMParser;
  for (const content of ["भवति", "अ &amp; ब &lt; ग", "<strong><em>भवति</em></strong>", '<a href="https://example.com/?a=1&amp;b=2">हलन्त्यम्</a>', "प्रथमः<br>द्वितीयः", "<mark style=\"background-color: yellow\">उत्तरम्</mark>"]) {
    const expected = parse(`<span style="${style}">${content}</span>`).body.firstElementChild!.innerHTML;
    const actual = decorateTemplateValue(content, attributes, style);
    assert.equal(parse(actual).body.innerHTML, parse(expected).body.innerHTML, "rendered content and formatting remain identical");
  }
  assert.equal(parses, 0, "no nested span means there is no decoration work");
  const decorated = parse(decorateTemplateValue('<strong><span style="font-size: 32px">उत्तरम्</span></strong>', attributes, style)).body;
  const span = decorated.querySelector<HTMLElement>("span")!;
  assert.equal(parses, 1);
  assert.equal(span.dataset.fieldInstance, attributes["data-field-instance"]);
  assert.equal(span.style.fontSize, "32px");
  assert.equal(span.style.color, "#166534");
  assert.equal(span.style.fontFamily, "Noto Serif Devanagari");
}));

test("cloned equivalent table cards reuse rendering and content or style updates invalidate it", () => withTemplateDom(parse => {
  let parses = 0;
  globalThis.DOMParser = class { parseFromString(html: string) { parses++; return parse(html); } } as unknown as typeof DOMParser;
  const template = newHomeworkTemplate("cached-card");
  const sections: CardSection[] = [{ id: "one", values: { answer: { text: "भवति", richText: '<span style="font-size: 32px">भवति</span>' } }, extraRows: [] }];
  const rendered = renderCardSections(template, sections);
  const initialParses = parses;
  assert.ok(initialParses > 0);
  assert.deepEqual(renderCardSections(structuredClone(template), structuredClone(sections)), rendered);
  assert.equal(parses, initialParses, "normalizing/cloning a table must not render all its unchanged cells again");
  sections[0].values.answer = { text: "भवतः" };
  assert.equal(renderCardSections(template, sections).text, "भवतः");
  template.rows[1].fields[0].fontSize = 40;
  assert.match(renderCardSections(template, sections).richText, /font-size: 40px/);
  sections.push({ id: "two", values: { answer: { text: "भवन्ति" } }, extraRows: [] });
  assert.equal(renderCardSections(template, sections).text, "भवतः\n\nभवन्ति");
}));

test("cached inline values stay sanitized and fresh while template typography can change", () => withTemplateDom(parse => {
  let parses = 0;
  globalThis.DOMParser = class { parseFromString(html: string) { parses++; return parse(html); } } as unknown as typeof DOMParser;
  const input = '<span><strong onclick="alert(1)">भवति</strong><script>alert(1)</script><a href="javascript:alert(1)">क</a></span>';
  const safe = inlineValueHtml(input);
  assert.doesNotMatch(safe, /script|onclick|javascript|alert/);
  for (let count = 0; count < 10; count++) assert.equal(inlineValueHtml(input), safe);
  assert.equal(parses, 1, "identical input is sanitized once");
  assert.match(inlineValueHtml(input.replace("भवति", "भवतः")), /भवतः/);
  assert.equal(parses, 2, "a changed value cannot reuse stale sanitized text");
  const template = newHomeworkTemplate("sanitize-style");
  const values = { answer: { text: "भवति", richText: "<span><strong>भवति</strong></span>" } };
  let rendered = parse(renderCardTemplate(template, values).richText);
  assert.equal(rendered.querySelector<HTMLElement>("strong")!.closest("span")!.style.fontSize, "22px");
  template.rows[1].fields[0].fontSize = 40;
  rendered = parse(renderCardTemplate(template, values).richText);
  assert.equal(rendered.querySelector<HTMLElement>("strong")!.closest("span")!.style.fontSize, "40px", "cached values still receive the current template defaults");
}));

test("refreshing one sidebar value does not rescan every field in a long edited card", () => withTemplateDom(parse => {
  const baseline = Array.from({ length: 100 }, (_, index) => `<p data-template-row="row${index}"><span data-field-instance="answer${index}">भवति ${index}</span><span data-field-instance="source${index}"><a href="https://example.com/${index}">हलन्त्यम्</a></span></p>`).join("");
  const authored = baseline.replace("भवति 10", "<em>भवति 10</em>");
  const generated = baseline.replace("भवति 70", "भवतः 70");
  let documentScans = 0;
  globalThis.DOMParser = class {
    parseFromString(html: string) {
      const document = parse(html);
      const query = document.body.querySelectorAll.bind(document.body);
      document.body.querySelectorAll = ((selector: string) => {
        if (selector === "[data-field-instance]") documentScans++;
        return query(selector);
      }) as typeof document.body.querySelectorAll;
      return document;
    }
  } as unknown as typeof DOMParser;
  const result = refreshEditedTemplate(authored, baseline, generated);
  assert.ok(documentScans <= 6, `one changed value must not cause full-card scans per field (${documentScans})`);
  const body = parse(result).body;
  assert.equal(body.querySelector('[data-field-instance="answer70"]')!.textContent, "भवतः 70");
  assert.equal(body.querySelector('[data-field-instance="answer10"] em')!.textContent, "भवति 10");
  assert.equal(body.querySelectorAll("[data-field-instance]").length, 200);
  assert.equal(body.querySelector('[data-field-instance="source70"] a')!.getAttribute("href"), "https://example.com/70");
}));

test("automatic gaps stay outside link labels and answers, including after edits and clearing a field", () => withTemplateDom(parse => {
  const template = newHomeworkTemplate("gaps");
  const sections = [{ id: "one", extraRows: [], values: {
    answer: { text: "भू" }, sutram: { text: "सूत्रम्", href: "https://example.com" }, example: { text: "तिप्" },
  } }];
  const rendered = renderCardSections(template, sections);
  const body = parse(rendered.richText).body;
  assert.equal(body.textContent, "भू सूत्रम् तिप्");
  assert.equal(body.querySelector("a")!.textContent, "सूत्रम्");
  const [captured] = cardSectionsFromText(template, sections, body.innerHTML);
  assert.deepEqual(Object.keys(captured.values).sort(), ["answer", "example", "sutram"]);
  assert.equal(captured.values.answer.text, "भू");
  assert.equal(captured.values.sutram.text, "सूत्रम्");
  assert.equal(captured.values.example.text, "तिप्");
  captured.values.sutram = { text: "" };
  assert.equal(parse(renderCardSections(template, [captured]).richText).body.textContent, "भू तिप्");
}));

test("spacing on older edited cards preserves handwritten gaps and only joins adjacent wrappers with a space", () => withTemplateDom(parse => {
  const template = newHomeworkTemplate("legacy-gaps");
  const values = { answer: { text: "A" }, example: { text: "B" } };
  const generated = renderCardTemplate(template, values).richText;
  template.rows[1].fields[0].spaceAfter = false;
  const baseline = renderCardTemplate(template, values).richText;
  const [a, b] = Array.from(parse(baseline).body.querySelectorAll("[data-field-instance]"));
  for (const gap of ["", " ", "   ", " / "]) {
    const authored = "<p><strong>" + a.outerHTML + "</strong>" + gap + "<em>" + b.outerHTML + "</em></p>";
    const body = parse(refreshEditedTemplate(authored, baseline, generated)).body;
    assert.equal(body.textContent, "A" + (gap || " ") + "B");
    assert.equal(body.querySelector("strong")!.textContent, "A");
    assert.equal(body.querySelector("em")!.textContent, "B");
  }
}));

test("refresh indexes follow sequential field and whole paragraph insertions", () => withTemplateDom(parse => {
  const field = (key: string, text: string) => `<span data-field-instance="${key}">${text}</span>`;
  const baseline = `<p>${field("a", "A")}</p><p>${field("c", "C")}</p>`;
  const authored = `<p>My note: <strong>${field("a", "A")}</strong></p><p>${field("c", "C")}</p>`;
  const generated = `<p>${field("f", "F")}${field("a", "A")}${field("b", "B")}</p><p>${field("d", "D")}${field("e", "E")}</p><p>${field("c", "C")}</p>`;
  const body = parse(refreshEditedTemplate(authored, baseline, generated)).body;
  assert.deepEqual(Array.from(body.querySelectorAll("[data-field-instance]")).map(span => span.getAttribute("data-field-instance")), ["f", "a", "b", "d", "e", "c"]);
  assert.equal(body.querySelectorAll("p").length, 3, "new multi-field paragraph is inserted only once");
  assert.match(body.firstElementChild!.textContent!, /My note:/);
  assert.equal(body.querySelector('[data-field-instance="a"]')!.parentElement!.tagName, "STRONG");
  assert.equal(body.querySelector('[data-field-instance="f"]')!.parentElement!.tagName, "P", "new fields do not inherit the adjacent field's wrapper");
  assert.equal(body.querySelector('[data-field-instance="b"]')!.parentElement!.tagName, "P");
}));

test("refresh indexes remove or replace all split fragments without losing neighbors", () => withTemplateDom(parse => {
  const field = (key: string, text: string) => `<span data-field-instance="${key}">${text}</span>`;
  const baseline = `<p>${field("a", "Old answer")}${field("b", "Neighbor")}</p>`;
  const authored = `<p><strong>${field("a", "Old ")}</strong><em>${field("a", "answer")}</em>${field("b", "Neighbor")}</p>`;
  const replaced = parse(refreshEditedTemplate(authored, baseline, `<p>${field("a", "नवीनम्")}${field("b", "Neighbor")}</p>`)).body;
  assert.equal(replaced.querySelectorAll('[data-field-instance="a"]').length, 1);
  assert.equal(replaced.querySelector('[data-field-instance="a"]')!.textContent, "नवीनम्");
  assert.equal(replaced.querySelector('[data-field-instance="b"]')!.textContent, "Neighbor");
  const removed = parse(refreshEditedTemplate(authored, baseline, `<p>${field("b", "Neighbor")}</p>`)).body;
  assert.equal(removed.querySelectorAll('[data-field-instance="a"]').length, 0);
  assert.equal(removed.querySelector('[data-field-instance="b"]')!.textContent, "Neighbor");
}));

function derivationRecoveryFixture(parse: (html: string) => Document) {
  const template = newHomeworkTemplate("derivation-recovery");
  template.rows = [{ id: "step", indent: 0, fields: [
    { id: "dhatu", label: "Dhatu", kind: "text", color: "" },
    { id: "plus", label: "Plus", kind: "constant", constantText: " + ", constantAlways: true, color: "" },
    { id: "pratyaya", label: "Pratyaya", kind: "text", color: "" },
    { id: "plus2", label: "Plus2", kind: "constant", constantText: " + ", constantWhenFieldId: "pratyaya2", color: "" },
    { id: "pratyaya2", label: "Pratyaya2", kind: "text", color: "" },
    { id: "open", label: "Open", kind: "constant", constantText: " [ ", constantWhenFieldId: "sutra", color: "" },
    { id: "sutra", label: "Sutra", kind: "sutra", color: "" },
    { id: "close", label: "Close", kind: "constant", constantText: " ]", constantWhenFieldId: "sutra", color: "" },
  ] }];
  const sections: CardSection[] = [{ id: "one", extraRows: [], values: { dhatu: { text: "खा खाद्" }, sutra: { text: "सूत्रम्", href: "https://example.com/sutra" } }, rowRepeats: [{ id: "copy", rowId: "step", newLine: true, values: { dhatu: { text: "धा" }, sutra: { text: "अन्यसूत्रम्" } } }] }];
  const baseline = renderCardSections(template, sections).richText;
  const body = parse(baseline).body;
  const field = (id: string, repeat = "") => Array.from(body.querySelectorAll<HTMLElement>("[data-field-instance]")).find(span => span.dataset.fieldInstance === JSON.stringify(["one", repeat, id]))!;
  return { template, sections, body, field, baseline };
}

test("generated spaces do not prevent recognition of a missing Pratyaya label", () => withTemplateDom(parse => {
  const { template, sections } = derivationRecoveryFixture(parse);
  for (const field of template.rows[0].fields) if (field.constantText) field.constantText = field.constantText.trim();
  sections[0].values.pratyaya = { text: "ए" };
  const body = parse(renderCardSections(template, sections).richText).body;
  const answer = body.querySelector('[data-field-label="pratyaya"]')!;
  answer.replaceWith(body.ownerDocument.createTextNode("ए"));
  const [captured] = cardSectionsFromText(template, sections, body.innerHTML);
  assert.equal(captured.values.pratyaya.text, "ए");
  assert.equal(parse(captured.editedText!.html).body.textContent, body.textContent);
}));

test("typing into an initially empty separator-defined Pratyaya captures its own value", () => withTemplateDom(parse => {
  for (const inheritedConstant of [true, false]) {
    const { template, sections, body, field } = derivationRecoveryFixture(parse);
    if (inheritedConstant) field("plus").textContent += "ए";
    else field("plus").after(body.ownerDocument.createTextNode("ए"));
    const beforeText = body.textContent;
    const captured = cardSectionsFromText(template, sections, body.innerHTML);
    assert.equal(captured[0].values.pratyaya.text, "ए");
    assert.equal(captured[0].values.pratyaya2, undefined);
    assert.equal(captured[0].values.dhatu.text, "खा खाद्");
    assert.equal(captured[0].values.sutra.href, "https://example.com/sutra");
    assert.equal(captured[0].rowRepeats![0].values.pratyaya, undefined);
    assert.equal(parse(captured[0].editedText!.html).body.textContent, beforeText, "recognition never rewrites visible text");
    assert.doesNotMatch(captured[0].values.pratyaya.richText!, /style=|<(strong|em)\b/, "ordinary inherited defaults are not local formatting");
  }
}));

test("empty multipart inputs beside known anchors do not block the uniquely delimited Pratyaya", () => withTemplateDom(parse => {
  for (const inheritedConstant of [true, false]) {
    const { template, sections } = derivationRecoveryFixture(parse);
    const parts = template.rows[0].fields.filter(field => !["plus2", "pratyaya2"].includes(field.id));
    parts.splice(1, 0, { id: "dhatubodha", label: "Dhatubodha", kind: "text", color: "" });
    parts.splice(parts.findIndex(field => field.id === "sutra"), 0, { id: "note", label: "Note", kind: "text", color: "" });
    template.rows[0].fields = [{ id: "parts", label: "Derivation", kind: "multipart", color: "", parts }];
    const body = parse(renderCardSections(template, sections).richText).body;
    const plus = Array.from(body.querySelectorAll<HTMLElement>("[data-field-instance]")).find(span => span.dataset.fieldInstance === JSON.stringify(["one", "", "plus"]))!;
    if (inheritedConstant) plus.textContent += "ए";
    else plus.after(body.ownerDocument.createTextNode("ए"));
    const first = cardSectionsFromText(template, sections, body.innerHTML);
    assert.equal(first[0].values.pratyaya.text, "ए");
    assert.equal(first[0].values.dhatubodha, undefined);
    assert.equal(first[0].values.note, undefined);
    assert.equal(first[0].rowRepeats![0].values.pratyaya, undefined);
    assert.equal(parse(first[0].editedText!.html).body.textContent, body.textContent);
    // The mounted editor can still send its original constant-owned markup
    // for the following keystroke before a normalized document is installed.
    if (inheritedConstant) plus.textContent += "त्";
    else plus.nextSibling!.textContent += "त्";
    const next = cardSectionsFromText(template, first, body.innerHTML);
    assert.equal(next[0].values.pratyaya.text, "एत्");
    assert.equal(parse(renderCardSections(template, next).richText).body.textContent, body.textContent);
    assert.doesNotMatch(next[0].values.pratyaya.richText!, /style=|<(strong|em)\b/);
  }
}));

test("repeated boundary separators with an empty neighboring input remain ambiguous", () => withTemplateDom(parse => {
  const { template, sections, body, field, baseline } = derivationRecoveryFixture(parse);
  template.rows[0].fields.splice(1, 0, { id: "dhatubodha", label: "Dhatubodha", kind: "text", color: "" });
  field("plus").textContent += "note + ए";
  sections[0].editedText = { html: body.innerHTML, baseline };
  const result = recoverCardSections(template, sections);
  assert.equal(result.recoveredCount, 0);
  assert.equal(result.sections, sections);
  assert.equal(result.ambiguities.length, 1);
}));

test("explicit recognition repairs old unlabelled text atomically and remains idempotent", () => withTemplateDom(parse => {
  const { template, sections, body, field, baseline } = derivationRecoveryFixture(parse);
  field("plus").after(body.ownerDocument.createTextNode("ए"));
  sections[0].editedText = { html: body.innerHTML, baseline };
  const before = structuredClone(sections);
  const result = recoverCardSections(template, sections);
  assert.equal(result.recoveredCount, 1);
  assert.equal(result.ambiguities.length, 0);
  assert.deepEqual(sections, before, "recognition preserves the prior undo snapshot");
  assert.equal(result.sections[0].values.pratyaya.text, "ए");
  assert.equal(parse(renderCardSections(template, result.sections).richText).body.textContent, body.textContent, "repair does not duplicate the old unlabelled answer");
  assert.equal(recoverCardSections(template, result.sections).sections, result.sections);
  const edited = structuredClone(result.sections);
  edited[0].values.pratyaya = { text: "ओ" };
  const rendered = parse(renderCardSections(template, edited).richText).body.textContent!;
  assert.match(rendered, /खा खाद् \+ ओ \[ सूत्रम्/);
  assert.doesNotMatch(rendered, /ए/);
}));

test("legacy metadata-only spans retain field identities through recognition and node rendering", () => withTemplateDom(parse => {
  const { template: raw, sections } = derivationRecoveryFixture(parse);
  raw.rows[0].fields = raw.rows[0].fields.filter(field => !["plus2", "pratyaya2"].includes(field.id));
  raw.rows[0].fields.splice(1, 0, { id: "dhatubodha", label: "Dhatubodha", kind: "text", color: "" });
  raw.rows[0].fields = [{ id: "parts", label: "Derivation", kind: "multipart", parts: raw.rows[0].fields, color: "" }];
  delete sections[0].rowRepeats;
  const template = normalizeCardTemplates([raw])[0];
  const mark = (id: string, text: string) => `<span data-field-instance='${JSON.stringify(["one", "", id])}' data-field-label="${id}" data-field-owner="card:${template.id}">${text}</span>`;
  const before = `<p data-template-row='["one","step"]'>${mark("dhatu", "खा खाद्")}${mark("plus", " + ")}`;
  const after = `${mark("open", " [ ")}${mark("sutra", '<a href="https://example.com/sutra">सूत्रम्</a>')}${mark("close", " ]")}</p>`;
  sections[0].editedText = { html: before + "<strong>ए</strong>" + after, baseline: before + after };
  const source = cardTemplateNodeData(template, {}, [], sections);
  const result = recoverCardSections(template, cardSections(source));
  assert.equal(result.recoveredCount, 1);
  const rendered = cardTemplateNodeData(template, {}, [], result.sections);
  for (const html of [result.sections[0].editedText!.html, rendered.richText]) {
    const body = parse(html).body;
    const spans = Array.from(body.querySelectorAll<HTMLElement>("[data-field-instance]"));
    assert.deepEqual(spans.map(span => JSON.parse(span.dataset.fieldInstance!)[2]), ["dhatu", "plus", "pratyaya", "open", "sutra", "close"]);
    assert.ok(spans.every(span => span.dataset.fieldLabel && span.dataset.fieldOwner === `card:${template.id}`));
    assert.equal(body.textContent, "खा खाद् + ए [ सूत्रम् ]");
    assert.equal(body.querySelector("a")!.getAttribute("href"), "https://example.com/sutra");
    assert.equal(body.querySelector("strong")!.textContent, "ए");
  }
  const schema = getSchema([StarterKit, FieldTextStyle, FieldLabel, ParagraphLayout, TemplateRowCollapse]);
  for (const [html, expectedIds] of [
    [sections[0].editedText.html, ["dhatu", "plus", "open", "sutra", "close"]],
    [rendered.richText, ["dhatu", "plus", "pratyaya", "open", "sutra", "close"]],
  ] as const) {
    const source = parse(html).body;
    const doc = ProseMirrorParser.fromSchema(schema).parse(source);
    const destination = parse("").body;
    destination.appendChild(DOMSerializer.fromSchema(schema).serializeFragment(doc.content, { document: destination.ownerDocument }));
    const spans = Array.from(destination.querySelectorAll<HTMLElement>("[data-field-instance]"));
    assert.deepEqual(spans.map(span => JSON.parse(span.dataset.fieldInstance!)[2]), expectedIds,
      "the actual editor schema must retain metadata-only fields without inline CSS");
    assert.ok(spans.every(span => span.dataset.fieldLabel && span.dataset.fieldOwner === `card:${template.id}`));
    assert.ok(spans.every(span => !span.hasAttribute("style")), "field identity must not create typography overrides");
    assert.equal(destination.textContent, source.textContent);
    assert.equal(destination.querySelector("strong")!.textContent, "ए");
    assert.equal(destination.querySelector("a")!.getAttribute("href"), "https://example.com/sutra");
    if (html === rendered.richText) assert.equal(doc.child(0).attrs.templateFontSize, String(template.style.fontSize) + "px",
      "field spans continue inheriting their paragraph typography");
    assert.ok(ProseMirrorParser.fromSchema(schema).parse(destination).eq(doc), "serialized field metadata survives a second editor parse");
  }
  assert.equal(recoverCardSections(template, result.sections).sections, result.sections);
}));

test("recognition preserves authored formatting and works in the correct repeated row", () => withTemplateDom(parse => {
  const { template, sections, body, field, baseline } = derivationRecoveryFixture(parse);
  field("plus", "copy").innerHTML += '<strong><span style="font-size: 32px">य</span></strong>';
  sections[0].editedText = { html: body.innerHTML, baseline };
  const result = recoverCardSections(template, sections);
  assert.equal(result.recoveredCount, 1);
  assert.equal(result.sections[0].values.pratyaya, undefined);
  const repeated = result.sections[0].rowRepeats![0].values.pratyaya;
  assert.equal(repeated.text, "य");
  assert.match(repeated.richText!, /<strong>/);
  assert.match(repeated.richText!, /font-size:\s*32px/);
  assert.equal(parse(result.sections[0].editedText!.html).body.textContent, body.textContent);
}));

test("unseparated empty fields are reported as ambiguous rather than guessed", () => withTemplateDom(parse => {
  const { template, sections, body, field } = derivationRecoveryFixture(parse);
  template.rows[0].fields = template.rows[0].fields.filter(item => item.id !== "plus2");
  field("plus").after(body.ownerDocument.createTextNode("ए"));
  sections[0].editedText = { html: body.innerHTML, baseline: renderCardSections(template, sections).richText };
  const result = recoverCardSections(template, sections);
  assert.equal(result.recoveredCount, 0);
  assert.equal(result.sections, sections);
  assert.deepEqual(result.ambiguities[0].fieldIds, ["pratyaya", "pratyaya2"]);
}));

test("recognition leaves existing input labels, foreign owners, deleted rows and edge notes alone", () => withTemplateDom(parse => {
  for (const mode of ["existing", "foreign", "deleted", "edge"]) {
    const { template, sections, body, field, baseline } = derivationRecoveryFixture(parse);
    if (mode === "existing") field("dhatu").textContent += " + ए";
    else if (mode === "edge") body.firstElementChild!.appendChild(body.ownerDocument.createTextNode(" + ए [ note ]"));
    else field("plus").after(body.ownerDocument.createTextNode("ए"));
    if (mode === "foreign") field("dhatu").setAttribute("data-field-owner", "card:other");
    if (mode === "deleted") sections[0].deletedRowIds = ["step"];
    sections[0].editedText = { html: body.innerHTML, baseline };
    const result = recoverCardSections(template, sections);
    assert.equal(result.recoveredCount, 0, mode);
    assert.equal(result.sections, sections, mode);
  }
}));
