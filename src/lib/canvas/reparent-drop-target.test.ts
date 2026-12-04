import assert from "node:assert/strict";
import test from "node:test";
import type { Edge, Node } from "@xyflow/react";
import { findReparentDropTarget, findMatrixReparentDropTarget, matrixReparentBranchIds } from "./reparent-drop-target";

function node(
  id: string,
  position: { x: number; y: number },
  size: { width: number; height: number },
  data: Record<string, unknown> = {}
): Node {
  return { id, type: "shape", position, style: size, data };
}

function edge(id: string, source: string, target: string): Edge {
  return { id, source, target, data: {} };
}

test("a wide Matrix row can be dropped on a narrow parent using the pointer", () => {
  const nodes = [
    node("old-parent", { x: 0, y: 0 }, { width: 220, height: 100 }),
    node("wide-row", { x: 240, y: 120 }, { width: 900, height: 70 }, { parentId: "old-parent" }),
    node("new-parent", { x: 40, y: 260 }, { width: 180, height: 140 }),
  ];
  const edges = [edge("old-wide", "old-parent", "wide-row")];

  assert.equal(
    findReparentDropTarget(nodes, edges, "wide-row", new Set(["wide-row"]), { x: 120, y: 320 }),
    "new-parent"
  );
});

test("a branch cannot be dropped on its own descendant", () => {
  const nodes = [
    node("parent", { x: 0, y: 0 }, { width: 200, height: 100 }),
    node("child", { x: 260, y: 0 }, { width: 200, height: 100 }, { parentId: "parent" }),
  ];
  const edges = [edge("parent-child", "parent", "child")];

  assert.equal(
    findReparentDropTarget(nodes, edges, "parent", new Set(["parent"]), { x: 300, y: 40 }),
    null
  );
});

test("existing Matrix reparenting stays scoped to unlocked Matrix cells", () => {
  const nodes = [
    node("root", {x:0,y:0}, {width:100,height:80}, {layoutMode:"matrix"}),
    node("child", {x:200,y:0}, {width:100,height:80}, {matrixRootId:"root",parentId:"root"}),
    node("parent", {x:400,y:0}, {width:100,height:80}, {matrixRootId:"root",parentId:"root"}),
    node("plain", {x:600,y:0}, {width:100,height:80}),
    node("foreign", {x:800,y:0}, {width:100,height:80}, {matrixRootId:"other"}),
  ];
  const find = (source="child", x=450, selected=[source], moveOnly=false, locked="") =>
    findMatrixReparentDropTarget(nodes, [], source, new Set([source]), {x,y:40}, selected, moveOnly, n=>n.id===locked);
  assert.equal(find(), "parent");
  assert.equal(find("child",50), "root");
  assert.equal(find("child",650), null);
  assert.equal(find("child",850), null);
  assert.equal(find("plain"), null);
  assert.equal(find("root"), null);
  assert.equal(find("child",450,["child","plain"]), null);
  assert.equal(find("child",450,["child"],true), null);
  assert.equal(find("child",450,["child"],false,"parent"), null);
  assert.equal(find("child",450,["child"],false,"child"), null);
  nodes.find(n=>n.id==="parent")!.data.parentId="child";
  assert.equal(find(), null, "cannot reparent to own descendant");
});

test("detached copied Matrix cells can join a Matrix together without flattening copied branches", () => {
 const nodes = [
  node("root",{x:0,y:0},{width:100,height:80},{layoutMode:"matrix"}),
  node("target",{x:200,y:0},{width:100,height:80},{matrixRootId:"root",parentId:"root"}),
  ...["one","two","three"].map((id,i)=>node(id,{x:400,y:i*100},{width:100,height:80},{matrixCell:true})),
  node("leaf",{x:500,y:0},{width:100,height:80},{matrixCell:true,parentId:"one"}),
 ];
 const selected=["one","two","three","leaf"];
 assert.deepEqual(matrixReparentBranchIds(nodes,[],selected),["one","two","three"]);
 const find=(x=250, locked="")=>findMatrixReparentDropTarget(nodes,[],"one",new Set(selected),{x,y:40},selected,false,n=>n.id===locked);
 assert.equal(find(),"target");
 assert.equal(find(250,"two"),null,"locked selection rejects the whole drop");
 assert.equal(find(250,"target"),null);
 assert.equal(find(550),null,"cannot drop any selected branch on its descendant");
 nodes.find(n=>n.id==="three")!.data={};
 assert.equal(find(),null,"mixing ordinary shapes must not create accidental links");
});
