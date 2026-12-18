import test from 'node:test';
import assert from 'node:assert/strict';
import '../assets/response-pacing.js';
const {targetMs,remainingMs}=globalThis.AtendeIAResponsePacing;
test('long replies take longer, with reasonable caps',()=>{
  assert.ok(targetMs('Oi!',0.5)>=2200);
  assert.ok(targetMs('x'.repeat(150),0.5)>targetMs('Oi!',0.5));
  assert.equal(targetMs('x'.repeat(1000),0.5),10500);
});
test('network and API latency count toward the natural pause',()=>{
  const text='x'.repeat(120);
  assert.equal(remainingMs(text,1000,0.5),targetMs(text,0.5)-1000);
  assert.equal(remainingMs(text,20000,0.5),0);
});
test('small bounded variation never produces a negative delay',()=>{
  assert.ok(targetMs('x'.repeat(100),0.99)>targetMs('x'.repeat(100),0.01));
  assert.ok(remainingMs('oi',0,0)>=0);
});