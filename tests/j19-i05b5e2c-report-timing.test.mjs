import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_CYCLE_MS,interpretCycleHeader} from '../src/privacy/report-timing.js';
const h=value=>({kind:'present',value});
const days={trustPresentCycleDays:true};
test('E2C default seven days requires separate absence authority',()=>{
  assert.equal(DEFAULT_CYCLE_MS,604800000);
  assert.deepEqual(interpretCycleHeader({kind:'absent'},days),{cycleMs:null,cycleSource:'absence-unverified'});
  assert.equal(interpretCycleHeader({kind:'absent'},{trustAbsentCycle:true}).cycleMs,DEFAULT_CYCLE_MS);
});
test('E2C visible override requires explicit days authority',()=>{
  assert.equal(interpretCycleHeader(h('10'),{trustAbsentCycle:true}).cycleMs,null);
  assert.equal(interpretCycleHeader(h('10'),{trustPresentCycleDays:'true'}).cycleMs,null);
  assert.deepEqual(interpretCycleHeader(h('10'),days),{cycleMs:864000000,cycleSource:'documented-override-days'});
});
test('E2C shorter and longer intervals are not clamped to seven days',()=>{
  for(const n of [1,3,7,15,30])assert.equal(interpretCycleHeader(h(String(n)),days).cycleMs,n*86400000);
});
test('E2C malformed, fractional, duplicate, overflow and ambiguous values hold',()=>{
  for(const v of ['0','-1','+7','07','7.5','7, 7','P7D','7 days',' 7','7 ','1e2','9007199254740991','9999999999999999',7,null,undefined]){
    assert.deepEqual(interpretCycleHeader(h(v),days),{cycleMs:null,cycleSource:'override-unverified'});
  }
});
test('E2C unreadable and unrecognized headers never default',()=>{
  for(const kind of ['unreadable','unrecognized','unexpected'])assert.equal(interpretCycleHeader({kind},{...days,trustAbsentCycle:true}).cycleMs,null);
});
