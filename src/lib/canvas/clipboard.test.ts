import assert from "node:assert/strict";
import test from "node:test";
import type { Edge, Node } from "@xyflow/react";
import {
  clipboardSelection,
  objectPasteParent,
  clearSelectedNodeContents,
  createManojalamClipboardPayload,
  isTextEditingTarget,
  MANOJALAM_NODES_MIME,
  parseManojalamClipboard,
  prepareDuplicatedNodeData,
  selectionWithHierarchyDescendants,
  serializeManojalamClipboard,
  shouldHandleCanvasClipboard,
  trimSelectedNodeContents,
  visibleBoardSelection,
} from "./clipboard";

function target(matches: boolean): EventTarget {
  return { closest: () => matches ? {} : null } as unknown as EventTarget;
}

test("canvas clipboard routing yields to active text editors", () => {
  assert.equal(isTextEditingTarget(target(true)), true);
  assert.equal(shouldHandleCanvasClipboard(target(false), target(true)), false);
  assert.equal(shouldHandleCanvasClipboard(target(false), target(false)), true);
});

test("canvas shortcuts yield to a focused native dropdown", () => {
  const dropdown = { closest: (selector: string) => selector.split(", ").includes("select") ? {} : null } as unknown as EventTarget;
  assert.equal(shouldHandleCanvasClipboard(dropdown, dropdown), false);
  assert.equal(shouldHandleCanvasClipboard(target(false), dropdown), false);
});

test("canvas shortcuts yield to paste-dialog buttons", () => {
  const button = { closest: (selector: string) => selector.includes("[role='dialog']") ? {} : null } as unknown as EventTarget;
  assert.equal(shouldHandleCanvasClipboard(button, button), false);
});

test("board select-all includes visible nodes and connectors only", () => {
  const nodes: Node[] = [
    { id: "visible", position: { x: 0, y: 0 }, data: {} },
    { id: "hidden", position: { x: 0, y: 0 }, data: {}, hidden: true },
  ];
  const edges: Edge[] = [
    { id: "edge-visible", source: "visible", target: "visible" },
    { id: "edge-hidden", source: "visible", target: "visible", hidden: true },
  ];

  assert.deepEqual(visibleBoardSelection(nodes, edges), {
    nodeIds: ["visible"],
    edgeIds: ["edge-visible"],
  });
});

test("copying a parent includes every descendant, owned text box, and internal connection", () => {
  const nodes: Node[] = [
    {
      id: "root",
      position: { x: 0, y: 0 },
      data: { parentId: null, childOrder: ["child"] },
    },
    {
      id: "child",
      position: { x: 100, y: 0 },
      data: { parentId: "root", childOrder: ["grandchild"] },
    },
    {
      id: "grandchild",
      position: { x: 200, y: 0 },
      data: { parentId: "child" },
    },
    {
      id: "child-note",
      type: "text",
      position: { x: 100, y: 100 },
      data: {
        externalNote: true,
        noteForNodeId: "child",
        text: "Owned explanation",
      },
    },
    {
      id: "other-root",
      position: { x: 0, y: 200 },
      data: { parentId: null, childOrder: ["outside"] },
    },
    {
      id: "outside",
      position: { x: 100, y: 200 },
      data: { parentId: "other-root" },
    },
  ];
  const edges: Edge[] = [
    { id: "root-child", source: "root", target: "child" },
    { id: "child-grandchild", source: "child", target: "grandchild" },
    { id: "root-grandchild-cross-link", source: "root", target: "grandchild" },
    { id: "root-outside-cross-link", source: "root", target: "outside" },
    { id: "other-outside", source: "other-root", target: "outside" },
  ];

  const selection = selectionWithHierarchyDescendants(nodes, edges, ["root"]);

  assert.deepEqual(selection.nodes.map((node) => node.id), [
    "root",
    "child",
    "grandchild",
    "child-note",
  ]);
  assert.deepEqual(selection.edges.map((edge) => edge.id), [
    "root-child",
    "child-grandchild",
    "root-grandchild-cross-link",
  ]);
});

test("copying a child includes its descendants without pulling in its parent", () => {
  const nodes: Node[] = [
    { id: "root", position: { x: 0, y: 0 }, data: { childOrder: ["child"] } },
    { id: "child", position: { x: 100, y: 0 }, data: { parentId: "root" } },
    { id: "leaf", position: { x: 200, y: 0 }, data: { parentId: "child" } },
  ];
  const edges: Edge[] = [
    { id: "root-child", source: "root", target: "child" },
    { id: "child-leaf", source: "child", target: "leaf" },
  ];

  const selection = selectionWithHierarchyDescendants(nodes, edges, ["child"]);

  assert.deepEqual(selection.nodes.map((node) => node.id), ["child", "leaf"]);
  assert.deepEqual(selection.edges.map((edge) => edge.id), ["child-leaf"]);
});

test("custom clipboard payload preserves rich text inside the copied node", () => {
  const nodes: Node[] = [{
    id: "shape-1",
    type: "shape",
    position: { x: 30, y: 40 },
    data: { text: "अग्निः", richText: "<p><strong>अग्निः</strong></p>" },
  }];
  const edges: Edge[] = [];
  const encoded = serializeManojalamClipboard(createManojalamClipboardPayload(nodes, edges));
  const decoded = parseManojalamClipboard(encoded);

  assert.equal(MANOJALAM_NODES_MIME, "application/x-manojalam-nodes");
  assert.equal(decoded?.nodes.length, 1);
  assert.equal((decoded?.nodes[0].data as Record<string, unknown>).richText, "<p><strong>अग्निः</strong></p>");
  assert.deepEqual(decoded?.nodes[0].position, { x: 30, y: 40 });
});

test("shape duplication preserves style and content by default", () => {
  const data = {
    text: "अग्निः",
    richText: '<p><span style="color: #dc2626">अ</span>ग्निः</p>',
    examples: ["अग्निमीळे"],
    tags: ["vedic"],
    fillColor: "#fef3c7",
    borderColor: "#d97706",
    fontSize: 24,
    parentId: "parent",
    childOrder: ["child"],
    matrixRootId: "parent",
    matrixIncompleteRowMode: "empty",
    matrixEmptySlots: [{ x: 10, y: 20, width: 30, height: 40 }],
    layoutVisualStyle: {
      rootId: "parent",
      mode: "matrix",
      fillColor: "#fef3c7",
    },
  };
  const duplicated = prepareDuplicatedNodeData(
    data,
    "shape",
    new Map([["parent", "parent-copy"], ["child", "child-copy"]])
  );

  assert.equal(duplicated.text, data.text);
  assert.equal(duplicated.richText, data.richText);
  assert.deepEqual(duplicated.examples, data.examples);
  assert.deepEqual(duplicated.tags, data.tags);
  assert.equal(duplicated.fillColor, data.fillColor);
  assert.equal(duplicated.borderColor, data.borderColor);
  assert.equal(duplicated.fontSize, data.fontSize);
  assert.equal(duplicated.parentId, "parent-copy");
  assert.deepEqual(duplicated.childOrder, ["child-copy"]);
  assert.equal(duplicated.matrixRootId, "parent-copy");
  assert.equal(duplicated.matrixIncompleteRowMode, "empty");
  assert.equal(duplicated.matrixEmptySlots, undefined);
  assert.equal(
    (duplicated.layoutVisualStyle as Record<string, unknown>).rootId,
    "parent-copy"
  );
  assert.notEqual(duplicated.examples, data.examples);
});

test("duplicating an owned text box remaps it to the duplicated shape", () => {
  const duplicated = prepareDuplicatedNodeData(
    {
      text: "Attached explanation",
      externalNote: true,
      noteForNodeId: "shape",
    },
    "note",
    new Map([["shape", "shape-copy"], ["note", "note-copy"]])
  );

  assert.equal(duplicated.externalNote, true);
  assert.equal(duplicated.noteForNodeId, "shape-copy");
  assert.equal(duplicated.text, "Attached explanation");
});

test("duplicating an owned text box alone keeps its existing owner", () => {
  const duplicated = prepareDuplicatedNodeData(
    {
      text: "Second explanation",
      externalNote: true,
      noteForNodeId: "shape",
    },
    "note",
    new Map([["note", "note-copy"]])
  );

  assert.equal(duplicated.noteForNodeId, "shape");
});

test("standalone clear content handles multiple shapes and text boxes without changing style", () => {
  const nodes: Node[] = [
    {
      id: "shape",
      type: "shape",
      position: { x: 0, y: 0 },
      data: {
        text: "अग्निः",
        richText: "<p>अग्निः</p>",
        mediaAttachments: [{
          id: "image-1",
          kind: "image",
          name: "fire.png",
          mimeType: "image/png",
          size: 1,
          dataUrl: "data:image/png;base64,AA==",
          createdAt: "2026-07-29T12:00:00.000Z",
        }],
        fillColor: "#fef3c7",
        borderColor: "#d97706",
      },
    },
    {
      id: "text-box",
      type: "text",
      position: { x: 100, y: 0 },
      data: {
        text: "fire",
        richText: "<p>fire</p>",
        fontSize: 24,
        textColor: "#dc2626",
      },
    },
    {
      id: "unselected-shape",
      type: "shape",
      position: { x: 200, y: 0 },
      data: { text: "keep me", fillColor: "#dbeafe" },
    },
  ];

  const cleared = clearSelectedNodeContents(nodes, new Set(["shape", "text-box"]));
  const shapeData = cleared.nodes[0].data as Record<string, unknown>;
  const textData = cleared.nodes[1].data as Record<string, unknown>;

  assert.deepEqual(cleared.clearedNodeIds, ["shape", "text-box"]);
  assert.equal(shapeData.text, "");
  assert.equal(shapeData.richText, "");
  assert.deepEqual(shapeData.mediaAttachments, []);
  assert.equal(shapeData.fillColor, "#fef3c7");
  assert.equal(shapeData.borderColor, "#d97706");
  assert.equal(textData.text, "");
  assert.equal(textData.richText, "");
  assert.equal(textData.fontSize, 24);
  assert.equal(textData.textColor, "#dc2626");
  assert.equal(cleared.nodes[2], nodes[2]);
});

test("selection trim cleans every selected object without flattening formatting", () => {
  const nodes: Node[] = [
    {
      id: "shape",
      type: "shape",
      position: { x: 0, y: 0 },
      data: {
        text: "  First sentence.  \n  Second sentence.  ",
        richText: "<p><strong>  First sentence.  </strong><br>  Second sentence.  </p>",
        fillColor: "#fef3c7",
      },
    },
    {
      id: "grammar",
      type: "grammar",
      position: { x: 100, y: 0 },
      data: {
        topic: "  Sandhi ",
        rule: "  vowels combine  \n  without outer spaces  ",
        examples: ["  deva + indra  \n  devendra  ", "already clean"],
        tags: ["  grammar  "],
      },
    },
    {
      id: "already-clean",
      type: "text",
      position: { x: 200, y: 0 },
      data: { text: "Keep spacing inside", richText: "<p>Keep spacing inside</p>" },
    },
    {
      id: "unselected",
      type: "shape",
      position: { x: 300, y: 0 },
      data: { text: "  leave alone  " },
    },
  ];

  const trimmed = trimSelectedNodeContents(
    nodes,
    new Set(["shape", "grammar", "already-clean"])
  );
  const shapeData = trimmed.nodes[0].data as Record<string, unknown>;
  const grammarData = trimmed.nodes[1].data as Record<string, unknown>;

  assert.deepEqual(trimmed.trimmedNodeIds, ["shape", "grammar"]);
  assert.equal(shapeData.text, "First sentence.\nSecond sentence.");
  assert.equal(
    shapeData.richText,
    "<p><strong>First sentence.</strong><br>Second sentence.</p>"
  );
  assert.equal(shapeData.fillColor, "#fef3c7");
  assert.equal(grammarData.topic, "Sandhi");
  assert.equal(grammarData.rule, "vowels combine\nwithout outer spaces");
  assert.deepEqual(grammarData.examples, ["deva + indra\ndevendra", "already clean"]);
  assert.deepEqual(grammarData.tags, ["grammar"]);
  assert.equal(trimmed.nodes[2], nodes[2]);
  assert.equal(trimmed.nodes[3], nodes[3]);
});

test("malformed or unsupported clipboard payloads are rejected", () => {
  assert.equal(parseManojalamClipboard("not-json"), null);
  assert.equal(parseManojalamClipboard('{"version":99,"nodes":[],"edges":[]}'), null);
  assert.equal(parseManojalamClipboard('{"version":1,"nodes":[{}],"edges":[]}'), null);
});


test("paste scope remembers explicitly selected objects and retains their owned notes", () => {
  const nodes: Node[] = [
    { id: "root", position: {x: 0, y: 0}, data: {childOrder: ["child"], richText: '<p><a href="https://example.com">Link</a></p>'} },
    { id: "child", position: {x: 0, y: 100}, data: {parentId: "root", childOrder: ["grandchild"]} },
    { id: "grandchild", position: {x: 0, y: 200}, data: {parentId: "child"} },
    { id: "note", position: {x: 200, y: 0}, data: {externalNote: true, noteForNodeId: "root"} },
  ];
  const edges: Edge[] = [{id: "rc", source: "root", target: "child"}, {id: "cg", source: "child", target: "grandchild"}];
  const payload = createManojalamClipboardPayload(nodes, edges, ["root"]);
  const restored = parseManojalamClipboard(serializeManojalamClipboard(payload))!;
  assert.deepEqual(clipboardSelection(restored, false).nodes.map(n => n.id), ["root", "note"]);
  assert.equal(clipboardSelection(restored, false).edges.length, 0);
  assert.equal(clipboardSelection(restored, false).nodes[0].data.richText, nodes[0].data.richText);
  assert.deepEqual(clipboardSelection(restored, true).nodes, nodes);
  restored.selectedNodeIds = ["root", "child"];
  assert.deepEqual(clipboardSelection(restored, false).nodes.map(n => n.id), ["root", "child", "note"]);
  assert.deepEqual(clipboardSelection(restored, false).edges.map(e => e.id), ["rc"]);
  delete restored.selectedNodeIds;
  assert.deepEqual(clipboardSelection(restored, false).nodes.map(n => n.id), ["root", "note"]);
  assert.equal(parseManojalamClipboard(JSON.stringify({...payload, selectedNodeIds: [42]})), null);
});


test("object paste targets one editable selected cell, never an ambiguous or generated selection", () => {
  const cell: Node = {id:"cell",type:"shape",position:{x:0,y:0},data:{matrixRootId:"root"}};
  assert.equal(objectPasteParent([cell],["cell"]),cell);
  assert.equal(objectPasteParent([cell],[]),undefined);
  assert.equal(objectPasteParent([cell],["cell","other"]),undefined);
  assert.equal(objectPasteParent([cell],["missing"]),undefined);
  for (const data of [{locked:true},{externalNote:true}]) {
    assert.equal(objectPasteParent([{...cell,data}],["cell"]),undefined);
  }
  assert.equal(objectPasteParent([{...cell,hidden:true}],["cell"]),undefined);
  for (const type of ["frame","sunburst","relationshipDiagram","junction"]) {
    assert.equal(objectPasteParent([{...cell,type}],["cell"]),undefined);
  }
});
test("clearing handwriting removes only strokes and leaves the undo source intact", () => {
  const ink = { width: 100, height: 60, strokes: [{ id: "stroke", color: "#123456", width: 2, points: [{ x: 3, y: 4, pressure: 0.5 }] }] };
  const node: Node = { id: "ink", type: "handwriting", position: { x: 10, y: 20 }, data: { ink } };
  const result = clearSelectedNodeContents([node], new Set(["ink"]));
  assert.deepEqual(result.clearedNodeIds, ["ink"]);
  assert.deepEqual(result.nodes[0].data.ink, { width: 100, height: 60, strokes: [] });
  assert.equal(ink.strokes.length, 1);
});

test("copied image notes link only to the copied image", () => {
  const data = { imageNotesFor: "page.png", noteForNodeId: "image", text: "My note" };
  const pair = prepareDuplicatedNodeData(data, "note", new Map([["note", "note-copy"], ["image", "image-copy"]]));
  assert.equal(pair.noteForNodeId, "image-copy");
  const alone = prepareDuplicatedNodeData(data, "note", new Map([["note", "note-copy"]]));
  assert.equal(alone.noteForNodeId, undefined);
  assert.equal(alone.imageNotesFor, undefined);
  assert.equal(alone.text, "My note");
});
