const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../finance-core.js');

const expense = {type:'expense',amount:1000,shares:{Pao:500,Tim:500},paid:{Pao:1000,Tim:0}};

test('unit correction preserves original numbers and updates THB, shares, schedules exactly once', () => {
  const old={...expense,id:'old',projectId:'trip'};
  const already=F.convertTransaction({...old,id:'already'},'JPY',0.24);
  const unrelated={...old,id:'other',projectId:'other'};
  const saving={id:'saving',projectId:'trip',type:'saving',amount:1000,owner:'Pao'};
  const settlement={id:'return',projectId:'trip',type:'settlement',amount:100,from:'Tim',to:'Pao'};
  const state={transactions:[old,already,unrelated,saving,settlement],recurring:[{id:'monthly',template:old},{id:'installment',kind:'installment',template:old,installmentTotalAmount:3000,installmentTotalShares:{Pao:1500,Tim:1500},installmentTotalPaid:{Pao:3000,Tim:0},totalInstallments:3,completedInstallments:1}]};
  const original=JSON.stringify(state);
  const result=F.correctProjectCurrency(state,'trip','JPY',0.23);
  assert.equal(result.transactions[0].fx.amount,1000);
  assert.equal(result.transactions[0].amount,230);
  assert.equal(F.debtDeltaPao(result.transactions[0]),115);
  assert.deepEqual(result.transactions.slice(1),state.transactions.slice(1));
  assert.equal(result.recurring[0].template.amount,230);
  assert.equal(result.recurring[1].installmentTotalAmount,690);
  assert.equal(result.recurring[1].fxInstallment.amount,3000);
  assert.equal(result.recurring[1].completedInstallments,1);
  assert.equal(JSON.stringify(state),original);
  assert.deepEqual(F.correctProjectCurrency(result,'trip','JPY',0.23),result);
  assert.throws(()=>F.correctProjectCurrency(state,'trip','JPY',0));
  assert.equal(JSON.stringify(state),original);
});

test('projects with multiple historical currencies reconcile without reinterpreting old amounts', () => {
  const yen = F.convertTransaction(expense,'JPY',0.23);
  const usd = F.convertTransaction({...expense,amount:10,shares:{Pao:5,Tim:5},paid:{Pao:10,Tim:0}},'USD',35);
  const baht = F.normalizeTransaction({...expense,amount:100});
  assert.deepEqual(F.currencyBreakdown([yen,usd,baht]),{amountTHB:680,byCurrency:{JPY:1000,USD:10,THB:100}});
  assert.deepEqual(F.currencyBreakdown([]),{amountTHB:0,byCurrency:{}});
  assert.equal( F.debtFor([yen,usd]),290);
});

test('yen booking reconciles totals, debt and immutable source snapshot', () => {
  const tx = F.convertTransaction(expense,'JPY',0.23);
  assert.equal(tx.amount,230);
  assert.deepEqual(tx.shares,{Pao:115,Tim:115});
  assert.equal(F.debtFor([tx]),115);
  assert.equal(F.totals([tx],'Pao').expense,115);
  assert.equal(tx.fx.amount,1000);
  const newer = F.convertTransaction(F.sourceTransaction(tx),'JPY',0.24);
  assert.equal(newer.amount,240);
  assert.equal(tx.amount,230);
  assert.equal(tx.fx.exchangeRateToTHB,0.23);
  assert.equal(F.validFx(JSON.parse(JSON.stringify(tx))),true);
});

test('rounding preserves both pairs and produces no debt for identical paid and owed shares', () => {
  for (const rate of [0.0007,0.23,1.1137,34.125]) {
    for (let i=10;i<200;i++) {
      const amount=i+0.03, shares={Pao:0.01,Tim:amount-0.01};
      const tx=F.convertTransaction({type:'expense',amount,shares,paid:shares},'JPY',rate);
      assert.equal(F.validPair(tx.shares,tx.amount),true);
      assert.equal(F.validPair(tx.paid,tx.amount),true);
      assert.equal(F.debtDeltaPao(tx),0);
    }
  }
});

test('invalid currency, missing or invalid rate, overflow and sub-satang amounts are rejected', () => {
  for (const rate of [undefined,'',null,0,-1,Infinity,NaN,'bad']) assert.throws(() => F.convertTransaction(expense,'JPY',rate));
  assert.throws(() => F.convertTransaction(expense,'BAD',1));
  assert.throws(() => F.convertTransaction(expense,'USD',1e20));
  assert.throws(() => F.convertTransaction({...expense,amount:0.01},'JPY',0.23));
});

test('legacy THB, savings and settlements keep existing accounting semantics', () => {
  assert.deepEqual(F.convertTransaction(expense),F.normalizeTransaction(expense));
  for (const tx of [{type:'settlement',amount:100,from:'Tim',to:'Pao'},{type:'saving',amount:100,owner:'Pao'}]) {
    assert.equal(F.convertTransaction(tx,'JPY',0.23).amount,100);
    assert.equal(F.convertTransaction(tx,'JPY',0.23).fx,undefined);
  }
});

test('foreign income and tampered backups are handled', () => {
  const tx=F.convertTransaction({type:'income',amount:100,shares:{Pao:70,Tim:30}},'USD',35.5);
  assert.equal(F.totals([tx],'Pao').income,2485);
  assert.equal(F.debtFor([tx]),0);
  assert.equal(F.validFx(tx),true);
  assert.equal(F.validFx({...tx,amount:3551}),false);
  assert.equal(F.validFx({...tx,fx:{...tx.fx,exchangeRateToTHB:0}}),false);
});
