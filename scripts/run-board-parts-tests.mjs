import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import ts from 'typescript';
const compile=spawnSync(process.execPath,['node_modules/typescript/bin/tsc','--outDir','.tmp/board-parts-test','--module','commonjs','--moduleResolution','node','--target','ES2022','--skipLibCheck','src/lib/storage/board-parts.ts'],{stdio:'inherit'});
if(compile.status)process.exit(compile.status);
const require=createRequire(import.meta.url);
const {splitBoardNode,joinBoardPart,changedBoardParts}=require('../.tmp/board-parts-test/board-parts.js');
const {PGlite}=createRequire(path.resolve('.tmp/image-storage-db/package.json'))('@electric-sql/pglite');
const authSchema=readFileSync('database/migrations/001_supabase_auth_boards.sql','utf8');
async function installProductionTimestampTrigger(database) {
 const functionSql=authSchema.match(/create or replace function public\.set_updated_at\(\)[\s\S]*?\$\$;/)?.[0];
 const triggerSql=authSchema.match(/drop trigger if exists set_boards_updated_at[\s\S]*?execute function public\.set_updated_at\(\);/)?.[0];
 assert.ok(functionSql && triggerSql,'exercise the actual production BEFORE UPDATE trigger');
 await database.exec(functionSql);await database.exec(triggerSql);
}
const db=new PGlite();
const board='20000000-0000-0000-0000-000000000001';
const original=[{id:'a',type:'shape',position:{x:10,y:20},style:{width:300},data:{text:'Preserve me',cardSections:[{values:{sutra:'Linked text'}}],userSize:{width:300,height:200}}},{id:'b',position:{x:50,y:60},data:{text:'Other object'}}];
assert.deepEqual(joinBoardPart(splitBoardNode(original[0])),original[0]);
const moved=structuredClone(original);moved[0].position.x=40;moved[0].data.userSize.width=400;moved[0].style.width=400;
const changes=changedBoardParts(original,moved);
assert.equal(changes.length,1);assert.equal(changes[0].body,undefined);assert.ok(JSON.stringify(changes).length<300);
const edited=structuredClone(moved);edited[0].data.text='Edited';assert.equal(changedBoardParts(moved,edited)[0].layout,undefined);
const initial='2026-01-01T00:00:00Z';let mutation=0;
const save=async(revision,order,parts,fields={})=>db.query('select public.save_board_parts($1,$2,$3,$4,$5,$6,$7) result',[board,revision,`30000000-0000-0000-0000-${String(++mutation).padStart(12,'0')}`,{version:1,settings:{cardTemplates:[]},edges:[]},order,parts,fields]);
try {
 await db.exec(`create role authenticated; create table public.boards(id uuid primary key,content jsonb,title text,description text,updated_at timestamptz);
 create function public.current_board_role(uuid) returns text language sql stable as $$select nullif(current_setting('test.access',true),'')$$;
 alter table public.boards enable row level security; grant select,update on public.boards to authenticated;
 create policy read_board on public.boards for select to authenticated using(public.current_board_role(id) is not null);
 create policy write_board on public.boards for update to authenticated using(public.current_board_role(id) in ('owner','editor'));
 `);
 await installProductionTimestampTrigger(db);
 await db.query('insert into public.boards values($1,$2,$3,null,$4)',[board,{version:1,nodes:original,settings:{}},'Original',initial]);
 const sql=readFileSync('database/migrations/006_board_parts.sql','utf8');await db.exec(sql);await db.exec(sql);
 const fix=readFileSync('database/migrations/007_non_retryable_board_conflicts.sql','utf8');await db.exec(fix);await db.exec(fix);
 const definitions=await db.query("select prosrc from pg_proc where proname in ('save_board_parts','protect_board_parts')");
 for(const row of definitions.rows){assert.ok(row.prosrc.includes('PT409'));assert.ok(!row.prosrc.includes('40001'));}
 await db.exec("set role authenticated; select set_config('test.access','owner',false)");
 await assert.rejects(db.query('insert into public.board_parts values($1,$2,$3,$4)',[board,'bypass',{},{}]),/permission denied/);
 await assert.rejects(save(initial,['a','b','missing'],changes),/Missing object parts/);
 assert.equal((await db.query('select count(*) n from public.board_parts')).rows[0].n,0);
 assert.equal((await db.query('select content from public.boards where id=$1',[board])).rows[0].content.storage,undefined);
 let result=await save(initial,['a','b'],changes);let revision=result.rows[0].result.updated_at;
 let read=(await db.query('select public.read_board_parts($1) result',[board])).rows[0].result;
 assert.equal(revision,read.board.updated_at,'RPC must acknowledge the final timestamp after the production trigger');
 assert.deepEqual(read.parts.map(joinBoardPart).sort((a,b)=>a.id.localeCompare(b.id)),moved);
 // Same request ID retries a committed save without changing its revision.
 mutation--;result=await save(initial,['a','b'],changes);assert.equal(result.rows[0].result.updated_at,revision);
 await assert.rejects(save(initial,['a','b'],[]),/changed since/);
 const beforeBody=(await db.query('select body::text body from public.board_parts where node_id=\'a\'')).rows[0].body;
 result=await save(revision,['a','b'],[{id:'a',layout:splitBoardNode({...moved[0],position:{x:100,y:200}}).layout}]);revision=result.rows[0].result.updated_at;
 assert.equal((await db.query('select body::text body from public.board_parts where node_id=\'a\'')).rows[0].body,beforeBody);
 // Invalid later operation rolls back earlier part writes in the same transaction.
 await assert.rejects(save(revision,['a','b','missing'],[{id:'a',body:{id:'a',data:{text:'must rollback'}}}]),/Missing object parts/);
 assert.equal((await db.query('select body::text body from public.board_parts where node_id=\'a\'')).rows[0].body,beforeBody);
 await db.exec("select set_config('test.access','viewer',false)");
 assert.ok((await db.query('select public.read_board_parts($1) result',[board])).rows[0].result.parts.length);
 await assert.rejects(save(revision,['a','b'],[]),/not editable|row-level security/);
 await db.exec("select set_config('test.access','',false)");
 assert.equal((await db.query('select public.read_board_parts($1) result',[board])).rows[0].result,null);
 await assert.rejects(save(revision,['a','b'],[]),/not editable/);
 await db.exec("select set_config('test.access','editor',false)");
 const added={id:'c',position:{x:1,y:2},data:{text:'new'}};
 result=await save(revision,['c','a'],[splitBoardNode(added)]);revision=result.rows[0].result.updated_at;
 read=(await db.query('select public.read_board_parts($1) result',[board])).rows[0].result;
 assert.deepEqual(read.board.content.nodeIds,['c','a']);assert.deepEqual(read.parts.map(x=>x.id).sort(),['a','c']);
 await assert.rejects(db.query('update public.boards set content=$1 where id=$2',[{nodes:original},board]),/new save format/);
 // Exercise the actual storage client against the SQL functions. Only network,
 // image transport and unrelated layer helpers are substituted here.
 let dropRequest=0;let loseResponse=0;let imageUploadFailures=0;let rpcCalls=[];
 const client={rpc:async(name,args)=>{
   rpcCalls.push({name,args});
   try {
     if(name==='read_board_parts')return {data:(await db.query('select public.read_board_parts($1) result',[args.target_board_id])).rows[0].result,error:null};
     if(dropRequest){dropRequest--;return {data:null,error:{message:'TypeError: Failed to fetch'}};}
     const data=(await db.query('select public.save_board_parts($1,$2,$3,$4,$5,$6,$7) result',[args.target_board_id,args.expected_updated_at,args.mutation_id,args.board_metadata,args.node_order,args.changed_parts,args.board_fields])).rows[0].result;
     if(loseResponse){loseResponse--;return {data:null,error:{message:'TypeError: Failed to fetch'}};}
     return {data,error:null};
   }catch(error){return {data:null,error};}
 }};
 const transpile=(file,resolve)=>{
   const exports={};new Function('require','exports',ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(resolve,exports);return exports;
 };
 const retry=transpile('src/lib/storage/save-retry.ts',()=>({}));
 const persistence=transpile('src/lib/canvas/node-persistence.ts',()=>({}));
 const store=transpile('src/lib/storage/board-store.ts',name=>{
   if(name==='./save-retry')return {retryBoardSave:attempt=>retry.retryBoardSave(attempt,async()=>{})};
   if(name==='./board-parts')return {changedBoardParts,joinBoardPart};
   if(name==='./board-images')return {loadBoardImages:async c=>c,storeBoardImages:async(_id,c)=>{
     if(imageUploadFailures){imageUploadFailures--;throw new Error('Image upload interrupted');}
     return c;
   }};
   if(name==='@/lib/config')return {BOARD_CONTENT_VERSION:1};
   if(name==='@/lib/supabase/client')return {requireSupabaseClient:()=>client};
   if(name==='./local-boards')return {isLocalBoardId:()=>false};
   if(name==='@/lib/canvas/node-persistence')return persistence;
   if(name==='@/lib/canvas/layers')return {normalizeCanvasLayers:c=>c??[],normalizeCanvasLayerMembership:(nodes,edges)=>({nodes,edges})};
   return {};
 });
 const row=(await db.query('select * from public.boards where id=$1',[board])).rows[0];
 row.updated_at=new Date(row.updated_at).toISOString();
 let loaded=await store.rowToBoard(row,'editor');
 assert.deepEqual(loaded.content.nodes.map(n=>n.id),['c','a']);
 let updated=structuredClone(loaded.content);updated.nodes[0].position.x=99;
 loseResponse=3;
 await assert.rejects(store.updateBoard(board,{content:updated},loaded),/./);
 const first=rpcCalls.at(-1).args;
 assert.equal(store.isOwnBoardSaveMutation(board,first.mutation_id),true);
 assert.equal(store.isOwnBoardSaveMutation(board,'another-tab-mutation'),false);
 assert.equal(store.isOwnBoardSaveMutation('another-board',first.mutation_id),false);
 assert.equal(store.isOwnBoardSaveMutation(board,null),false);
 assert.equal(first.changed_parts.length,1);assert.equal(first.changed_parts[0].body,undefined);
 loseResponse=1;
 const retryStart=rpcCalls.length;
 const saved=await store.updateBoard(board,{content:updated},loaded);
 assert.equal(rpcCalls.length,retryStart+2);
 assert.deepEqual(rpcCalls.at(-1).args,rpcCalls.at(-2).args,'automatic retry must reuse the exact mutation payload');
 assert.equal(rpcCalls.at(-1).args.mutation_id,first.mutation_id);
 assert.equal(saved.content.nodes[0].position.x,99);
 assert.equal(store.isOwnBoardSaveMutation(board,first.mutation_id),true,'acknowledged saves remain identifiable as realtime echoes');
 // A no-op and selection/DOM measurement changes issue no network write.
 const calls=rpcCalls.length;
 assert.equal(await store.updateBoard(board,{content:saved.content},saved),saved);
 assert.equal(rpcCalls.length,calls);
 const selected=structuredClone(saved.content);selected.nodes[0].selected=true;selected.nodes[0].measured={width:50,height:50};
 await store.updateBoard(board,{content:selected},saved);assert.equal(rpcCalls.length,calls);
 // A dropped request and a committed save with a lost response are different
 // outcomes of the same transport error. Both must disqualify a local no-op.
 const readCloud=async()=>{
   const snapshot=(await db.query('select public.read_board_parts($1) result',[board])).rows[0].result;
   snapshot.parts.sort((a,b)=>a.id.localeCompare(b.id));
   return snapshot;
 };
 const beforeUndo=await readCloud();
 const abandoned=structuredClone(saved.content);abandoned.nodes[0].position.x=101;
 dropRequest=3;
 await assert.rejects(store.updateBoard(board,{content:abandoned},saved),{message:'TypeError: Failed to fetch'});
 const abandonedId=rpcCalls.at(-1).args.mutation_id;
 assert.deepEqual(await readCloud(),beforeUndo);
 // Resolve the exact dropped request first, then apply the current undone
 // snapshot against that acknowledged revision. Never report an unchecked no-op.
 const checkCalls=rpcCalls.length;
 let afterUndo=await store.updateBoard(board,{content:saved.content},saved);
 assert.equal(rpcCalls.length,checkCalls+2);
 assert.equal(rpcCalls[checkCalls].args.mutation_id,abandonedId);
 const check=rpcCalls.at(-1).args;
 assert.notEqual(check.mutation_id,abandonedId);
 assert.notEqual(check.expected_updated_at,saved.updatedAt);
 assert.equal(check.changed_parts[0].layout.position.x,99);
 assert.deepEqual(check.board_fields,{});
 assert.deepEqual(afterUndo.content,saved.content);
 assert.notEqual(afterUndo.updatedAt,saved.updatedAt);
 const checkedCloud=await readCloud();
 assert.equal(checkedCloud.board.updated_at,afterUndo.updatedAt);
 assert.equal(checkedCloud.board.content.mutationId,check.mutation_id);
 assert.deepEqual(checkedCloud.parts,beforeUndo.parts);
 const cleanCalls=rpcCalls.length;
 await store.updateBoard(board,{content:afterUndo.content},afterUndo);
 assert.equal(rpcCalls.length,cleanCalls);
 // A committed request whose response was lost must also reconcile when the
 // user has since changed text, layout, viewport and the title.
 const abandonedAgain=structuredClone(afterUndo.content);abandonedAgain.nodes[0].position.x=102;
 loseResponse=3;
 await assert.rejects(store.updateBoard(board,{content:abandonedAgain},afterUndo),{message:'TypeError: Failed to fetch'});
 const lostCheck=rpcCalls.at(-1).args;
 const checkCommitted=await readCloud();
 assert.equal(checkCommitted.board.content.mutationId,lostCheck.mutation_id);
 assert.notEqual(checkCommitted.board.updated_at,afterUndo.updatedAt);
 const newer=structuredClone(abandonedAgain);newer.nodes[0].position.x=103;
 newer.nodes[0].data.text='Edited while waiting for save';newer.viewport={x:25,y:30,zoom:0.8};
 const retryCalls=rpcCalls.length;
 afterUndo=await store.updateBoard(board,{title:'Latest title',content:newer},afterUndo);
 assert.equal(rpcCalls.length,retryCalls+2);
 assert.deepEqual(rpcCalls[retryCalls].args,lostCheck,'reconciliation must replay the original payload, not the current edits');
 const newerRequest=rpcCalls.at(-1).args;
 assert.notEqual(newerRequest.mutation_id,lostCheck.mutation_id);
 assert.equal(newerRequest.expected_updated_at,checkCommitted.board.updated_at);
 assert.equal(newerRequest.changed_parts[0].layout.position.x,103);
 assert.equal(newerRequest.changed_parts[0].body.data.text,newer.nodes[0].data.text);
 assert.deepEqual(afterUndo.content,newer);assert.equal(afterUndo.title,'Latest title');
 const newerCloud=await readCloud();
 assert.deepEqual(newerCloud.board.content.metadata.viewport,newer.viewport);
 assert.equal(newerCloud.parts.find(p=>p.id===newer.nodes[0].id).body.data.text,newer.nodes[0].data.text);
 await store.updateBoard(board,{content:afterUndo.content},afterUndo);
 assert.equal(rpcCalls.length,retryCalls+2);
 // Undoing an unacknowledged committed edit is safe only after proving our
 // mutation is still current; the final write must restore the latest intent.
 const changed=structuredClone(afterUndo.content);changed.nodes[0].position.x=123;
 loseResponse=3;
 await assert.rejects(store.updateBoard(board,{content:changed},afterUndo),{message:'TypeError: Failed to fetch'});
 const lost=rpcCalls.at(-1).args;
 const committed=await readCloud();
 assert.equal(committed.board.content.mutationId,lost.mutation_id);
 assert.notEqual(committed.board.updated_at,afterUndo.updatedAt);
 assert.equal(committed.parts.find(p=>p.id===changed.nodes[0].id).layout.position.x,123);
 assert.equal(store.getBoardSaveBaseline(board).updatedAt,afterUndo.updatedAt);
 const undoCalls=rpcCalls.length;
 const undone=await store.updateBoard(board,{content:afterUndo.content},afterUndo);
 assert.equal(rpcCalls.length,undoCalls+2);
 assert.deepEqual(rpcCalls[undoCalls].args,lost);
 const undo=rpcCalls.at(-1).args;
 assert.notEqual(undo.mutation_id,lost.mutation_id);
 assert.equal(undo.expected_updated_at,committed.board.updated_at);
 assert.equal(undo.changed_parts[0].layout.position.x,103);
 assert.deepEqual(undo.board_fields,{});
 assert.deepEqual((await readCloud()).parts,newerCloud.parts);
 assert.deepEqual(undone.content,afterUndo.content);
 // Keep the proven receipt when uploading newer content fails between saves.
 const beforeUpload=structuredClone(undone.content);beforeUpload.nodes[0].position.x=130;
 loseResponse=3;
 await assert.rejects(store.updateBoard(board,{content:beforeUpload},undone),{message:'TypeError: Failed to fetch'});
 const uploadCommitted=await readCloud();
 const afterUpload=structuredClone(beforeUpload);afterUpload.nodes[0].position.x=131;
 imageUploadFailures=1;
 await assert.rejects(store.updateBoard(board,{content:afterUpload},undone),{message:'Image upload interrupted'});
 const uploadRetryCalls=rpcCalls.length;
 const uploaded=await store.updateBoard(board,{content:afterUpload},undone);
 assert.equal(rpcCalls.length,uploadRetryCalls+1);
 assert.equal(rpcCalls.at(-1).args.expected_updated_at,uploadCommitted.board.updated_at);
 assert.equal(uploaded.content.nodes[0].position.x,131);
 // A different tab saving after our lost response changes the mutation ID.
 // Replaying our exact request must conflict and leave that remote work intact.
 const local=structuredClone(uploaded.content);local.nodes[0].position.x=140;
 loseResponse=3;
 await assert.rejects(store.updateBoard(board,{content:local},uploaded),{message:'TypeError: Failed to fetch'});
 const ownLost=rpcCalls.at(-1).args;
 const ownCommitted=await readCloud();
 const remotePart=structuredClone(ownCommitted.parts.find(p=>p.id!==local.nodes[0].id));
 remotePart.body.data.text='Other tab preserved';
 await save(ownCommitted.board.updated_at,ownCommitted.board.content.nodeIds,[{id:remotePart.id,body:remotePart.body}]);
 const remoteCommitted=await readCloud();
 local.nodes[0].position.x=141;
 const conflictCalls=rpcCalls.length;
 await assert.rejects(store.updateBoard(board,{content:local},uploaded),{code:'PT409'});
 assert.equal(rpcCalls.length,conflictCalls+1);
 assert.deepEqual(rpcCalls.at(-1).args,ownLost);
 assert.deepEqual(await readCloud(),remoteCommitted);
 assert.equal(store.getBoardSaveBaseline(board).updatedAt,uploaded.updatedAt);
 await assert.rejects(store.updateBoard(board,{content:local},uploaded),{code:'PT409'});
 assert.deepEqual(await readCloud(),remoteCommitted,'repeated conflict must never overwrite the remote version');
 const rejectedNoOpCalls=rpcCalls.length;
 await assert.rejects(store.updateBoard(board,{content:uploaded.content},uploaded),{code:'PT409'});
 assert.equal(rpcCalls.length,rejectedNoOpCalls,'a known stale revision cannot become saved after undoing local edits');
 assert.deepEqual(await readCloud(),remoteCommitted);
 // A remote save after the pending request was acknowledged, but before the
 // newer edit could upload, must still fail the next revision-checked write.
 const reloaded=await store.rowToBoard(remoteCommitted.board,'editor');
 const beforeRace=structuredClone(reloaded.content);beforeRace.nodes[0].position.x=145;
 loseResponse=3;
 await assert.rejects(store.updateBoard(board,{content:beforeRace},reloaded),{message:'TypeError: Failed to fetch'});
 const afterRace=structuredClone(beforeRace);afterRace.nodes[0].position.x=146;
 imageUploadFailures=1;
 await assert.rejects(store.updateBoard(board,{content:afterRace},reloaded),{message:'Image upload interrupted'});
 const acknowledged=await readCloud();
 await save(acknowledged.board.updated_at,acknowledged.board.content.nodeIds,[],{title:'Remote title after acknowledgement'});
 const raced=await readCloud();const raceCalls=rpcCalls.length;
 await assert.rejects(store.updateBoard(board,{content:afterRace},reloaded),{code:'PT409'});
 assert.equal(rpcCalls.length,raceCalls+1);
 assert.equal(rpcCalls.at(-1).args.expected_updated_at,acknowledged.board.updated_at);
 assert.deepEqual(await readCloud(),raced);
 // A title-only retry must keep the content of the acknowledged pending save,
 // not restore the stale caller baseline's content.
 const titleBase=await store.rowToBoard(raced.board,'editor');
 const pendingContent=structuredClone(titleBase.content);pendingContent.nodes[0].position.x=147;
 loseResponse=3;
 await assert.rejects(store.updateBoard(board,{content:pendingContent},titleBase),{message:'TypeError: Failed to fetch'});
 const titleSaved=await store.updateBoard(board,{title:'Title only'},titleBase);
 assert.deepEqual(titleSaved.content,pendingContent);
 assert.equal(titleSaved.title,'Title only');
 assert.deepEqual(rpcCalls.at(-1).args.changed_parts,[]);
 assert.deepEqual(rpcCalls.at(-1).args.board_fields,{title:'Title only'});
 // Concurrent callers cannot replace a request while it is awaiting responses.
 // The second call resolves the first request before saving its newer snapshot.
 const concurrentA=structuredClone(titleSaved.content);concurrentA.nodes[0].position.x=150;
 const concurrentB=structuredClone(titleSaved.content);concurrentB.nodes[0].position.x=151;
 loseResponse=3;const concurrentCalls=rpcCalls.length;
 const concurrent=await Promise.allSettled([
   store.updateBoard(board,{content:concurrentA},titleSaved),
   store.updateBoard(board,{content:concurrentB},titleSaved),
 ]);
 assert.equal(concurrent[0].status,'rejected');assert.equal(concurrent[1].status,'fulfilled');
 assert.equal(rpcCalls.length,concurrentCalls+5);
 for(let i=1;i<4;i++)assert.deepEqual(rpcCalls[concurrentCalls+i].args,rpcCalls[concurrentCalls].args);
 assert.equal(concurrent[1].value.content.nodes[0].position.x,151);
 assert.equal((await readCloud()).parts.find(p=>p.id===concurrentB.nodes[0].id).layout.position.x,151);
 // An unrelated stale session must not consume another session's receipt.
 const concurrencyBase=concurrent[1].value;
 const lastPending=structuredClone(concurrencyBase.content);lastPending.nodes[0].position.x=152;
 loseResponse=3;
 await assert.rejects(store.updateBoard(board,{content:lastPending},concurrencyBase),{message:'TypeError: Failed to fetch'});
 const protectedCalls=rpcCalls.length;
 await assert.rejects(store.updateBoard(board,{content:loaded.content},loaded),{code:'PT409'});
 assert.equal(rpcCalls.length,protectedCalls);
 assert.equal((await store.updateBoard(board,{content:lastPending},concurrencyBase)).content.nodes[0].position.x,152);
 // Pin implicit baselines before queueing too: an already-successful first
 // caller does not authorize a second stale snapshot to overwrite its work.
 const implicitA=structuredClone(lastPending);implicitA.nodes[0].position.x=153;
 const implicitB=structuredClone(lastPending);implicitB.nodes[0].position.x=154;
 const implicit=await Promise.allSettled([
   store.updateBoard(board,{content:implicitA}),
   store.updateBoard(board,{content:implicitB}),
 ]);
 assert.equal(implicit[0].status,'fulfilled');assert.equal(implicit[1].status,'rejected');
 assert.equal(implicit[1].reason.code,'PT409');
 assert.equal((await readCloud()).parts.find(p=>p.id===implicitA.nodes[0].id).layout.position.x,153);
 // Re-reading in the background cannot advance an editor's explicit revision.
 await store.rowToBoard((await db.query('select * from public.boards where id=$1',[board])).rows[0],'editor');
 const stale=structuredClone(loaded.content);stale.nodes[0].data.text='stale write';
 await assert.rejects(store.updateBoard(board,{content:stale},loaded),/changed since/);
 const backup=transpile('src/lib/storage/board-backup.ts',()=>({}));
 assert.match(backup.saveErrorMessage({code:'40001',message:'Your local recovery copy is preserved.'}),/recovery copy is preserved/);
 assert.match(backup.saveErrorMessage({code:'57014',message:'timeout'}),/database timed out/);
 assert.doesNotMatch(backup.saveErrorMessage({message:'TypeError: Failed to fetch',details:'private stack'}),/private stack/);
 console.log('PASS: legacy conversion, layout-only saves, preserved template text, atomic rollback, revisions, lost-response retries, add/delete/reorder, access controls, old-client protection.');
 console.log('PASS: actual storage client load/save, lost-response reconciliation with newer edits and undo, interrupted image upload recovery, real remote conflicts before/after acknowledgement, title-only retries, concurrent requests, realtime mutation identity, no-op measurement saves, explicit stale-session protection, classified errors.');
} finally {await db.close();}

const ownerDb=new PGlite();
try {
 await ownerDb.exec(`create role authenticated; create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.user',true),'')::uuid$$;
 grant usage on schema auth to authenticated;
 create table public.boards(id uuid primary key,user_id uuid,content jsonb,title text,description text,updated_at timestamptz);
 alter table public.boards enable row level security;
 grant select,update on public.boards to authenticated;
 create policy own_read on public.boards for select to authenticated using(user_id=auth.uid());
 create policy own_update on public.boards for update to authenticated using(user_id=auth.uid());`);
 await installProductionTimestampTrigger(ownerDb);
 const owner='10000000-0000-0000-0000-000000000001';
 await ownerDb.query('insert into public.boards values($1,$2,$3,$4,null,$5)',[board,owner,{nodes:original},'Owner-only',initial]);
 await ownerDb.exec(readFileSync('database/migrations/006_board_parts.sql','utf8'));
 await ownerDb.exec(readFileSync('database/migrations/007_non_retryable_board_conflicts.sql','utf8'));
 await ownerDb.exec(`set role authenticated; select set_config('test.user','${owner}',false)`);
 const args=[board,initial,'30000000-0000-0000-0000-000000000099',{version:1},['a','b'],changes,{}];
 await ownerDb.query('select public.save_board_parts($1,$2,$3,$4,$5,$6,$7)',args);
 assert.equal((await ownerDb.query('select public.read_board_parts($1) value',[board])).rows[0].value.parts.length,2);
 await ownerDb.exec("select set_config('test.user','10000000-0000-0000-0000-000000000002',false)");
 assert.equal((await ownerDb.query('select public.read_board_parts($1) value',[board])).rows[0].value,null);
 await assert.rejects(ownerDb.query('select public.save_board_parts($1,$2,$3,$4,$5,$6,$7)',args),/not editable/);
 console.log('PASS: owner-only production schema without collaboration, owner save/read, cross-account read/write denial.');
} finally {await ownerDb.close();}
