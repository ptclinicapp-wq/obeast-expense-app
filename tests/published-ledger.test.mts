import test from 'node:test';
import assert from 'node:assert/strict';
import { appendPublishedSaving, appendPublishedTransfer, projectPublishedLedger, removePublishedTransfer, updatePublishedEntry, updatePublishedGoal, updatePublishedProject, type PublishedLedger } from '../src/prototype/legacyProjection.ts';
import { debt, personalSummary } from '../src/prototype/model.ts';
import { PUBLISHED_KEY, prepareEntryUpdate, readPublishedSnapshot, writePublishedSnapshot } from '../src/prototype/publishedStorage.ts';

test('published ledger projection preserves both payers, withdrawals and source data', () => {
  const source: PublishedLedger = {schemaVersion:6,settings:{primaryUser:'Pao'},categories:{expense:['อาหาร'],income:['เงินเดือน']},projects:[],pockets:[{id:'g',name:'ออม',goal:1000,openingBalance:200,owner:'Pao'}],recurring:[{id:'r'}],transactions:[
    {id:'bill',type:'expense',amount:1000,datetime:'2026-12-04T12:00:00',category:'อาหาร',shares:{Pao:400,Tim:600},paid:{Pao:700,Tim:300}},
    {id:'income',type:'income',amount:1000,datetime:'2026-12-04T12:00:00',category:'เงินเดือน',shares:{Pao:600,Tim:400}},
    {id:'save',type:'saving',amount:100,datetime:'2026-12-04T12:00:00',direction:'out',allocations:[{user:'Pao',amount:100,pocketId:'g'}]},
    {id:'payment',type:'settlement',amount:100,datetime:'2026-12-04T12:00:00',from:'Tim',to:'Pao'}]};
  const before=structuredClone(source); const result=projectPublishedLedger(source);
  assert.deepEqual(source,before);
  assert.deepEqual(personalSummary(result,'2026-12'),{income:600,expense:400,saving:-100,available:300});
  assert.equal(debt(result.entries,result.settlements).net,200);
  assert.equal(result.deposits[0].amount,-100);
});

test('projection refuses ambiguous data or unsupported currency instead of guessing', () => {
  const source: PublishedLedger={settings:{},categories:{expense:[],income:[]},projects:[{id:'p',name:'Japan',currency:'JPY'}],pockets:[],transactions:[]};
  assert.throws(()=>projectPublishedLedger(source),/อัตราแลกเปลี่ยน/);
  source.projects[0].budget=1000; source.projects[0].exchangeRateToTHB=0.25;
  assert.equal(projectPublishedLedger(source).projects[0].budget,250);
  source.projects=[];source.transactions=[{id:'bad',type:'expense',amount:100,datetime:'2026-12-04',shares:{Pao:50,Tim:50}}];
  assert.throws(()=>projectPublishedLedger(source),/ผู้จ่าย/);
});

test('updating a supported entry retains unrelated source data and both payer amounts', () => {
  const source: PublishedLedger={settings:{primaryUser:'Pao'},categories:{expense:['อาหาร'],income:[]},projects:[],pockets:[],recurring:[{id:'keep'}],transactions:[{id:'bill',type:'expense',amount:1000,datetime:'2026-12-04T12:00:00',category:'อาหาร',shares:{Pao:400,Tim:600},paid:{Pao:700,Tim:300}}]};
  const before=structuredClone(source); const entry=projectPublishedLedger(source).entries[0];
  const updated=updatePublishedEntry(source,{...entry,note:'แก้ไข'});
  assert.deepEqual(source,before);
  assert.deepEqual(updated.transactions[0].paid,{Pao:700,Tim:300});
  assert.deepEqual(updated.recurring,source.recurring);
  assert.equal(updated.transactions[0].datetime,source.transactions[0].datetime);
  source.transactions[0].fx={currency:'JPY'};
  assert.throws(()=>updatePublishedEntry(source,entry),/สกุลเงินต่างประเทศ/);
});

test('storage update rejects a stale snapshot without overwriting the other version', () => {
  const source: PublishedLedger={settings:{},categories:{expense:['อาหาร'],income:[]},projects:[],pockets:[],transactions:[{id:'a',type:'expense',amount:100,datetime:'2026-12-04',category:'อาหาร',shares:{Pao:50,Tim:50},paid:{Pao:100,Tim:0}}]};
  const values=new Map([[PUBLISHED_KEY,JSON.stringify(source)]]);
  const storage={getItem:(key:string)=>values.get(key) ?? null,setItem:(key:string,value:string)=>{values.set(key,value)}};
  const old=readPublishedSnapshot(storage)!;
  const next=prepareEntryUpdate(old,{...old.projection.entries[0],note:'changed'});
  const other=JSON.stringify({...source,recurring:[{id:'other'}]});
  values.set(PUBLISHED_KEY,other);
  assert.throws(()=>writePublishedSnapshot(storage,old,next),/เปลี่ยนระหว่างแก้ไข/);
  assert.equal(values.get(PUBLISHED_KEY),other);
  values.set(PUBLISHED_KEY,old.raw);
  writePublishedSnapshot(storage,old,next);
  assert.equal(readPublishedSnapshot(storage)?.source.transactions[0].note,'changed');
});

test('one transfer remains one legacy row while preserving all project allocations', () => {
  const source: PublishedLedger={settings:{},categories:{expense:[],income:[]},projects:[{id:'trip',name:'trip',currency:'THB'}],pockets:[],transactions:[]};
  const next=appendPublishedTransfer(source,'transfer',[{id:'a',transferId:'transfer',date:'2026-12-04',from:'tim',amount:510,project:''},{id:'b',transferId:'transfer',date:'2026-12-04',from:'tim',amount:190,project:'trip'}]);
  assert.equal(next.transactions.length,1);
  assert.equal(next.transactions[0].amount,700);
  const projected=projectPublishedLedger(next);
  assert.deepEqual(projected.settlements.map(s=>[s.project,s.amount]),[['',510],['trip',190]]);
  assert.equal(debt(projected.entries,projected.settlements).net,-700);
  assert.deepEqual(removePublishedTransfer(next,'transfer'),source);
  assert.throws(()=>appendPublishedTransfer(next,'transfer',projected.settlements));
});

test('saving writes retain owner and withdrawal cannot exceed the original pocket balance', () => {
  const source: PublishedLedger={settings:{},categories:{expense:[],income:[]},projects:[],pockets:[{id:'g',name:'เงินออม',goal:1000,openingBalance:100,owner:'Pao'}],transactions:[]};
  const next=appendPublishedSaving(source,{id:'withdraw',goalId:'g',amount:25,date:'2026-12-04',person:'pao',direction:'out'});
  assert.equal(projectPublishedLedger(next).deposits[0].amount,-25);
  assert.throws(()=>appendPublishedSaving(next,{id:'too-much',goalId:'g',amount:76,date:'2026-12-04',person:'pao',direction:'out'}),/เกิน/);
  assert.throws(()=>appendPublishedSaving(source,{id:'wrong',goalId:'g',amount:10,date:'2026-12-04',person:'tim',direction:'in'}),/เจ้าของ/);
  assert.equal(source.transactions.length,0);
});

test('project and goal edits keep exchange rates, owners and original balances', () => {
  const source:PublishedLedger={settings:{},categories:{expense:[],income:[]},projects:[{id:'p',name:'Trip',currency:'JPY',budget:1000,exchangeRateToTHB:0.25,status:'Planning'}],pockets:[{id:'g',name:'Goal',goal:1000,openingBalance:200,owner:'Tim'}],transactions:[]};
  const view=projectPublishedLedger(source);
  const changedProject=updatePublishedProject(source,{...view.projects[0],name:'Japan'});
  assert.equal(changedProject.projects[0].exchangeRateToTHB,0.25);
  assert.equal(changedProject.projects[0].budget,1000);
  assert.throws(()=>updatePublishedProject(source,{...view.projects[0],budget:300}),/เว็บเดิม/);
  const changedGoal=updatePublishedGoal(source,{...view.goals[0],name:'New'});
  assert.equal(changedGoal.pockets[0].owner,'Tim');
  assert.equal(changedGoal.pockets[0].openingBalance,200);
});
