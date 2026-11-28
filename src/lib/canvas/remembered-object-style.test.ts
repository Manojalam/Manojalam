import assert from 'node:assert/strict';
import test from 'node:test';
import { captureObjectStyle, rememberObjectStyle, withRememberedObjectStyle } from './remembered-object-style';
test('styles are type-specific and exclude content, geometry and templates',()=>{
 rememberObjectStyle({id:'source',type:'shape',position:{x:1,y:2},data:{fillColor:'red',fontSize:30,text:'secret',shapeType:'circle',cardSections:[{id:'s'}],locked:true}});
 const target={id:'target',type:'shape',position:{x:20,y:30},data:{text:'',shapeType:'diamond'}};
 const next=withRememberedObjectStyle(target);
 assert.equal(next.data.fillColor,'red');assert.equal(next.data.fontSize,30);assert.equal(next.data.text,'');assert.equal(next.data.shapeType,'diamond');assert.equal(next.data.cardSections,undefined);assert.equal(next.data.locked,undefined);assert.deepEqual(next.position,target.position);
 assert.deepEqual(withRememberedObjectStyle({...target,type:'sticky'}).data,target.data);
 assert.deepEqual(captureObjectStyle({richText:'<b>old</b>',width:900,rotation:90}),{});
});
