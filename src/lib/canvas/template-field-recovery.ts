import type { BoardCardTemplate, CardSection, CardTemplateField, CardTemplateRow } from "../types";
import { fieldSpacePrefix } from "./template-field-spacing";

export interface TemplateFieldAmbiguity {
  sectionId: string;
  repeatId: string;
  rowId: string;
  fieldIds: string[];
  text: string;
}

type Identity = [string, string, string];
type Range = { from: number; to: number; field: CardTemplateField };
const identityAttributes = ["data-field-instance", "data-field-label", "data-field-owner", "data-field-name"];
const identity = (element: Element | null): Identity | undefined => {
  try {
    const key = JSON.parse(element?.getAttribute("data-field-instance") || "null");
    if (Array.isArray(key) && key.length === 3 && key.every(item => typeof item === "string")) return key as Identity;
  } catch { /* Foreign or malformed labels are not recovery anchors. */ }
};

/** Recover only exact, separator-bounded gaps. Existing editable labels remain authoritative. */
export function recoverTemplateFieldsInBody(
  body: HTMLElement,
  template: BoardCardTemplate,
  sections: CardSection[],
  flatten: (fields: CardTemplateField[]) => CardTemplateField[],
): { recoveredCount: number; ambiguities: TemplateFieldAmbiguity[] } {
  let recoveredCount = 0;
  const ambiguities: TemplateFieldAmbiguity[] = [];
  const fieldsByRow = new Map(template.rows.map(row => [row, flatten(row.fields)]));
  const existing = new Set(Array.from(body.querySelectorAll("[data-field-instance]")).map(span => span.getAttribute("data-field-instance")!));
  for (const paragraph of Array.from(body.querySelectorAll<HTMLElement>("p"))) {
    const labelled = Array.from(paragraph.querySelectorAll("[data-field-instance]"));
    if (labelled.some(span => {
      const owner = span.closest("[data-field-owner]")?.getAttribute("data-field-owner");
      return owner && owner !== "card:" + template.id;
    })) continue;
    const labels = labelled.map(identity).filter((key): key is Identity => !!key && !key[2].startsWith(fieldSpacePrefix));
    // This legacy inference compares a single field sequence. Ordered copies
    // and generated literals have their own storage keys and can look just
    // like a missing base field surrounded by separators. Capture them by ID.
    if (labels.some(([, , id]) => id.startsWith("@occ:") || id.startsWith("@literal:"))) continue;
    const instances = new Set(labels.map(([section, repeat]) => JSON.stringify([section, repeat])));
    // Older inline repeats share a paragraph; their unlabelled gaps are ambiguous.
    if (instances.size !== 1) continue;
    const [sectionId, repeatId] = JSON.parse([...instances][0]) as [string, string];
    const section = sections.find(item => item.id === sectionId);
    if (!section) continue;
    const entry = repeatId ? section.rowRepeats?.find(item => item.id === repeatId) : section;
    if (!entry) continue;
    let row: CardTemplateRow | undefined;
    try {
      const key = JSON.parse(paragraph.dataset.templateRow || "null");
      if (Array.isArray(key) && key[0] === sectionId) row = template.rows.find(item => item.id === key[1]);
    } catch { /* Legacy paragraphs can still have unambiguous field identities. */ }
    if (!row) {
      const matches = template.rows.filter(candidate => labels.every(key => fieldsByRow.get(candidate)!.some(field => field.id === key[2])));
      if (matches.length === 1) row = matches[0];
    }
    if (!row || (repeatId && "rowId" in entry && entry.rowId !== row.id)) continue;
    if (section.deletedRowIds?.includes(repeatId || row.id)) continue;
    const fields = fieldsByRow.get(row)!;
    const byId = new Map(fields.map(field => [field.id, field]));
    const missing = fields.filter(field => field.kind !== "constant" && !existing.has(JSON.stringify([sectionId, repeatId, field.id])));
    if (!missing.length) continue;

    const runs: { node: Text; from: number; to: number; label: Element | null; key?: Identity }[] = [];
    let text = "";
    const walk = (node: Node) => {
      if (node.nodeType === 3) {
        const label = node.parentElement?.closest("[data-field-instance]") ?? null;
        const key = identity(label);
        // Match authored separators against the original text, excluding only
        // intact, generated gaps. Leave the corresponding DOM nodes in place.
        if (key?.[2].startsWith(fieldSpacePrefix) && label?.textContent === " ") return;
        const from = text.length;
        text += node.textContent || "";
        runs.push({ node: node as Text, from, to: text.length, label, key });
      } else if (node.nodeType === 1 && (node as Element).tagName === "BR") text += "\n";
      else for (const child of Array.from(node.childNodes)) walk(child);
    };
    walk(paragraph);
    const anchors = new Map<string, { index: number; from: number; to: number }>();
    for (const run of runs) {
      const key = run.key;
      if (!key || key[0] !== sectionId || key[1] !== repeatId || byId.get(key[2])?.kind === "constant" || !byId.has(key[2])) continue;
      const current = anchors.get(key[2]);
      if (current) current.to = run.to;
      else anchors.set(key[2], { index: fields.findIndex(field => field.id === key[2]), from: run.from, to: run.to });
    }
    const ordered = [...anchors.values()].sort((a, b) => a.from - b.from);
    if (ordered.some((anchor, index) => index && (anchor.index <= ordered[index - 1].index || anchor.from < ordered[index - 1].to))) continue;
    const boundaries = [{ index: -1, from: 0, to: 0 }, ...ordered, { index: fields.length, from: text.length, to: text.length }];
    const recovered: Range[] = [];
    for (let gap = 1; gap < boundaries.length; gap++) {
      const left = boundaries[gap - 1], right = boundaries[gap];
      const tokens = fields.slice(left.index + 1, right.index);
      const inputs = tokens.filter(field => field.kind !== "constant");
      if (!inputs.length || inputs.some(field => !missing.includes(field))) continue;
      const value = text.slice(left.to, right.from);
      if (!value.trim() || value.includes("\n") || value.length > 20_000) continue;
      // Never absorb a labelled foreign field or free text at a paragraph edge.
      if (left.index < 0 || right.index === fields.length || runs.some(run => run.to > left.to && run.from < right.from && run.key
        && (run.key[0] !== sectionId || run.key[1] !== repeatId || byId.get(run.key[2])?.kind !== "constant"))) continue;
      const inputIds = new Set(inputs.map(field => field.id));
      const values = new Map(fields.filter(field => field.kind !== "constant").map(field => [field.id,
        inputIds.has(field.id) ? "" : anchors.has(field.id)
          ? text.slice(anchors.get(field.id)!.from, anchors.get(field.id)!.to) : entry.values[field.id]?.text || ""]));
      const constants = tokens.filter(field => field.kind === "constant" && field.constantText);
      const dependencies = (field: CardTemplateField) => {
        const group = row!.fields.find(item => item.kind === "multipart" && flatten([item]).some(part => part.id === field.id));
        const scope = group ? flatten([group]) : row!.fields;
        const dependency = scope.find(item => item.id === field.constantWhenFieldId);
        return flatten(dependency ? [dependency] : scope).filter(item => item.kind !== "constant"
          && (!field.constantWhenFieldId || !!dependency || item.id === field.constantWhenFieldId)).map(item => item.id);
      };
      const deps = new Map(constants.map(field => [field.id, dependencies(field)]));
      const optional = constants.filter(field => !field.constantAlways && !deps.get(field.id)!.some(id => values.get(id)?.trim())
        && deps.get(field.id)!.some(id => inputIds.has(id)));
      if (optional.length > 6 || inputs.length > 6) continue;
      const solutions = new Map<string, Range[]>();
      let ambiguous = false;
      for (let variant = 0; variant < 2 ** optional.length; variant++) {
        const visible = new Map(constants.map(field => [field.id, !!field.constantAlways || deps.get(field.id)!.some(id => values.get(id)?.trim())
          || (optional.includes(field) && !!(variant & (1 << optional.indexOf(field))))]));
        const forcedEmpty = new Set(constants.filter(field => !visible.get(field.id)).flatMap(field => deps.get(field.id)!.filter(id => inputIds.has(id))));
        const visibleTokens = tokens.filter(field => field.kind === "constant" ? visible.get(field.id) && field.constantText : !forcedEmpty.has(field.id));
        const firstLiteral = visibleTokens.findIndex(field => field.kind === "constant");
        const lastLiteral = visibleTokens.map(field => field.kind === "constant").lastIndexOf(true);
        if (firstLiteral < 0) continue;
        // An omitted input beside a surviving editable anchor can be proven
        // empty when the first/last literal occupies that exact boundary.
        // Never assign boundary text to it or guess between adjacent inputs.
        const leadingEmpty = firstLiteral > 0;
        const trailingEmpty = lastLiteral < visibleTokens.length - 1;
        const patternTokens = visibleTokens.slice(firstLiteral, lastLiteral + 1);
        const pattern: (string | CardTemplateField[])[] = [];
        for (const field of patternTokens) {
          const last = pattern.at(-1);
          if (field.kind === "constant") {
            if (typeof last === "string") pattern[pattern.length - 1] = last + field.constantText!;
            else pattern.push(field.constantText!);
          } else if (Array.isArray(last)) last.push(field);
          else pattern.push([field]);
        }
        if (!value.startsWith(pattern[0] as string) || !value.endsWith(pattern.at(-1) as string)) continue;
        const assigned = new Map(values);
        const ranges: Range[] = [];
        let cursor = (pattern[0] as string).length;
        let uncertain = (leadingEmpty && value.indexOf(pattern[0] as string, 1) >= 0)
          || (trailingEmpty && value.indexOf(pattern.at(-1) as string) !== value.length - (pattern.at(-1) as string).length);
        let matched = true;
        for (let index = 1; index < pattern.length; index += 2) {
          const group = pattern[index] as CardTemplateField[];
          const separator = pattern[index + 1] as string;
          const end = value.indexOf(separator, cursor);
          if (end < 0) { matched = false; break; }
          // Repeated separators inside an answer and adjacent empty fields are
          // ambiguous. Do not use a greedy match or guess a linguistic split.
          if (value.indexOf(separator, end + 1) >= 0) uncertain = true;
          const payload = value.slice(cursor, end);
          if (group.length > 1 && payload.trim()) uncertain = true;
          for (const field of group) {
            assigned.set(field.id, payload);
            if (payload.trim()) ranges.push({ field, from: left.to + cursor, to: left.to + end });
          }
          cursor = end + separator.length;
        }
        if (matched && uncertain) ambiguous = true;
        if (!matched || cursor !== value.length || constants.some(field => visible.get(field.id)
          !== (!!field.constantAlways || deps.get(field.id)!.some(id => assigned.get(id)?.trim())))) continue;
        if (uncertain) ambiguous = true;
        else if (ranges.length) solutions.set(JSON.stringify(ranges.map(range => [range.field.id, range.from, range.to])), ranges);
      }
      if (!ambiguous && solutions.size === 1) recovered.push(...[...solutions.values()][0]);
      else if (ambiguous || solutions.size > 1) ambiguities.push({ sectionId, repeatId, rowId: row.id, fieldIds: inputs.map(field => field.id), text: value });
    }
    if (!recovered.length) continue;
    // Split only text nodes; preserve their links, formatting wrappers and exact
    // text. Constant ancestors cannot retain ownership of the recovered child.
    const cleared = new Set<Element>();
    for (const run of runs.filter(run => recovered.some(range => range.from < run.to && range.to > run.from))) {
      for (let parent = run.node.parentElement; parent && parent !== paragraph; parent = parent.parentElement) {
        if (parent.hasAttribute("data-field-instance")) cleared.add(parent);
      }
    }
    const originalLabels = new Map(runs.map(run => [run, run.label ? identityAttributes.map(name => [name, run.label!.getAttribute(name)] as const) : []]));
    for (const element of cleared) for (const attribute of Array.from(element.attributes)) if (attribute.name.startsWith("data-field-")) element.removeAttribute(attribute.name);
    for (const run of runs) {
      const ranges = recovered.filter(range => range.from < run.to && range.to > run.from);
      if (!ranges.length && ![...cleared].some(element => element.contains(run.node))) continue;
      const cuts = [...new Set([run.from, run.to, ...ranges.flatMap(range => [Math.max(run.from, range.from), Math.min(run.to, range.to)])])].sort((a, b) => a - b);
      const fragment = body.ownerDocument.createDocumentFragment();
      for (let index = 1; index < cuts.length; index++) {
        const from = cuts[index - 1], to = cuts[index];
        const range = ranges.find(range => range.from <= from && range.to >= to);
        const span = body.ownerDocument.createElement("span");
        if (range) {
          const attrs = [JSON.stringify([sectionId, repeatId, range.field.id]), range.field.id, "card:" + template.id, range.field.label];
          identityAttributes.forEach((name, index) => span.setAttribute(name, attrs[index]));
          // Capture inherits marks from surrounding links/bold wrappers, but
          // span typography needs to travel with the newly labelled run too.
          for (const property of ["color", "font-size", "font-family", "font-weight", "font-style", "text-decoration", "vertical-align", "background-color", "letter-spacing"]) {
            for (let parent = run.node.parentElement; parent && parent !== paragraph; parent = parent.parentElement) {
              const value = parent.style.getPropertyValue(property);
              if (value) { span.style.setProperty(property, value); break; }
            }
          }
        } else for (const [name, value] of originalLabels.get(run)!) if (value !== null) span.setAttribute(name, value);
        span.textContent = text.slice(from, to);
        fragment.appendChild(span);
      }
      run.node.parentNode!.insertBefore(fragment, run.node);
      run.node.parentNode!.removeChild(run.node);
    }
    recoveredCount += recovered.length;
  }
  return { recoveredCount, ambiguities };
}
