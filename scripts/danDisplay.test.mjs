// node --experimental-strip-types --test scripts/danDisplay.test.mjs
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {danDisplay} from '../src/components/danDisplay.ts'

for (const [mark, client, raw, acc, expected, note, reason] of [
  ['EX-06','Malody V',96,97.60667419433594,96.5,'dan.checkEligibility'],
  ['EX-04','Malody V',96,96.02156829833984,96,'dan.checkEligibility'],
  ['EX-07','Malody V',96,94.65093994140625,96.5],
  ['REG-09','Malody V',95,99.72198486328125,95.5,'dan.checkEligibility'],
  ['REG-10','4.3.7',95,99.74,95,'dan.checkEligibility'],
  ['EX-FINAL','4.3.7',96,95.99,96],
  ['EX-FINAL','Malody V',96,96.49999,96.5],
  ['REG-06','Malody V',95,99,95.5,'dan.invalid','INVALID_MOD'],
  ['REG-05','Malody V',95,94,95],
]) {
  test(mark + ' ' + client, () => {
    const record = Object.freeze({status:'FAIL',line:raw,play:{client,acc},failReason:reason})
    assert.deepEqual(danDisplay('v3',mark,record),{line:expected,mismatch:raw !== expected,note})
  })
}
test('preserve other series, missing play and non-failure states', () => {
  for (const status of ['NONE','PASS','Choke']) {
    const record = {status,line:97}
    assert.equal(danDisplay('v3','EX-06',record).line,97)
    assert.deepEqual(danDisplay('ring','EX-06',{...record,play:{client:'Malody V',acc:99}}),
      {line:97,mismatch:false,note:undefined})
  }
})
