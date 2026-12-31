import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { compare, formatReport } from '../src/lockguard.mjs';

const lock = (packages, lockfileVersion = 3) => ({ lockfileVersion, packages: { '': { name: 'demo' }, ...packages } });
const entry = (version = '1.0.0', extra = {}) => ({ version, resolved: `https://registry.npmjs.org/example/-/example-${version}.tgz`, integrity: 'sha512-abc', ...extra });
const path = 'node_modules/example';
const codes = (result) => result.findings.map(({ code }) => code);

test('clean version bump, added and removed packages; v2 accepted', () => {
  const a = lock({ [path]: entry(), 'node_modules/removed': entry() }, 2);
  const b = lock({ [path]: entry('2.0.0', { integrity: 'sha512-new' }), 'node_modules/new': entry() });
  const r = compare(a, b);
  assert.deepEqual(r.changes, { added: 1, removed: 1, changed: 1 });
  assert.deepEqual(r.findings, []);
});
test('new, updated, or newly introduced install scripts; unchanged does not repeat', () => {
  const a = lock({ [path]: entry(), 'node_modules/up': entry('1', { hasInstallScript: true }), 'node_modules/same': entry('1', { hasInstallScript: true }) });
  const b = lock({ [path]: entry('1.0.0', { hasInstallScript: true }), 'node_modules/up': entry('2', { hasInstallScript: true }), 'node_modules/same': entry('1', { hasInstallScript: true }), 'node_modules/new': entry('1', { hasInstallScript: true }) });
  assert.deepEqual(compare(a,b).findings.map(f=>f.path), ['node_modules/example','node_modules/new','node_modules/up']);
  assert.deepEqual(codes(compare(a,b)), Array(3).fill('install-script'));
});
test('same version integrity mismatch, previously recorded integrity lost', () => {
  assert.deepEqual(codes(compare(lock({ [path]: entry() }), lock({ [path]: entry('1.0.0', { integrity: 'sha512-diff' }) }))), ['integrity-changed']);
  assert.deepEqual(codes(compare(lock({ [path]: entry() }), lock({ [path]: entry('2.0', { integrity: undefined }) }))), ['integrity-removed']);
});
test('source host, port or protocol changes; path-only change does not flag', () => {
  const a = lock({ [path]: entry() });
  for(const resolved of ['https://mirror.example.org/example.tgz','http://registry.npmjs.org/example.tgz','https://registry.npmjs.org:444/example.tgz','git+https://registry.npmjs.org/repo#commit']) {
    assert.deepEqual(codes(compare(a,lock({ [path]:entry('1.0.0',{resolved}) }))),['source-changed']);
  }
  assert.equal(compare(a,lock({ [path]:entry('1.0.0',{resolved:'https://registry.npmjs.org/another.tgz'}) })).findings.length,0);
  assert.equal(compare(a,lock({ [path]:entry('1.0.0',{resolved:undefined}) })).findings.length,0);
});
test('handles nested dependencies, ignores root/workspace records and link-only entries', () => {
  const nested = 'node_modules/a/node_modules/@scope/b';
  const a = lock({ 'packages/my-workspace':entry(), 'node_modules/my-workspace':{ link:true, resolved:'packages/my-workspace' }, [nested]:entry() });
  const b = lock({ 'packages/my-workspace':entry('2',{hasInstallScript:true}), 'node_modules/my-workspace':{ link:true, resolved:'packages/my-workspace' }, [nested]:entry('2',{hasInstallScript:true}) });
  assert.equal(compare(a,b).findings[0].path,nested);
  assert.deepEqual(compare(a,b).changes,{added:0,removed:0,changed:1});
});
test('rejects invalid lockfiles/metadata rather than silently accepting', () => {
  for(const invalid of [null, [], {lockfileVersion:1}, {lockfileVersion:3,packages:[]}, lock({[path]:null}), lock({[path]:{hasInstallScript:'true'}}), lock({[path]:{version:42}})]) {
    assert.throws(()=>compare(invalid,lock({})));
  }
});
test('report never renders raw URL, raw integrity, or command/markdown injection', () => {
  const unsafe='node_modules/x\n::error::evil`<script>\u001b[0m';
  const a=lock({ [unsafe]: entry('1',{resolved:'https://old.example.com/pkg'}) });
  const b=lock({ [unsafe]: entry('1',{resolved:'https://user:password123@new.example.com/pkg?token=secrettoken',integrity:'very-private-value',hasInstallScript:true}) });
  const report=formatReport(compare(a,b));
  for(const forbidden of ['password123','secrettoken','very-private-value','::error::','<script>','\u001b']) assert.ok(!report.includes(forbidden));
  assert.match(report,/source changed/i);
});
test('CLI returns 0/1/2, sanitizes failures, and action writes a summary', () => {
  const dir=mkdtempSync(join(tmpdir(),'lockguard-test-'));
  try {
    const a=join(dir,'a.json'), b=join(dir,'b.json'), summary=join(dir,'summary.md');
    writeFileSync(a,JSON.stringify(lock({[path]:entry()}))); writeFileSync(b,JSON.stringify(lock({[path]:entry('2')})));
    const run=(args,env={})=>spawnSync(process.execPath,['src/lockguard.mjs',...args],{encoding:'utf8',env:{...process.env,...env}});
    assert.equal(run([a,b]).status,0);
    writeFileSync(b,JSON.stringify(lock({[path]:entry('2',{hasInstallScript:true})})));
    assert.equal(run([a,b]).status,1);
    const action=run([],{GITHUB_ACTIONS:'true',INPUT_BEFORE:a,INPUT_AFTER:b,GITHUB_STEP_SUMMARY:summary});
    assert.equal(action.status,1); assert.match(readFileSync(summary,'utf8'),/install script/i);
    writeFileSync(b,'{"secret-123":broken}');
    const invalid=run([a,b]); assert.equal(invalid.status,2); assert.ok(!invalid.stderr.includes('secret-123'));
    assert.equal(run([]).status,2);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
test('new non-default source is a review signal; it is not alleged malicious', () => {
  const a=lock({});
  for(const resolved of ['http://registry.npmjs.org/p.tgz','https://mirror.example.org/p.tgz','git+ssh://git@example.org/project#hash','file:../path.tgz']) {
    assert.deepEqual(codes(compare(a,lock({[path]:entry('1',{resolved})}))),['non-default-source']);
  }
  assert.deepEqual(codes(compare(a,lock({[path]:entry()}))),[]);
});
test('newly observed non-default source is a signal even when the previous resolved origin was unknown', () => {
  const a=lock({[path]:entry('1',{resolved:undefined})});
  const b=lock({[path]:entry('1',{resolved:'https://mirror.example.org/p.tgz'})});
  assert.deepEqual(codes(compare(a,b)),['non-default-source']);
});
test('large reports keep counts of every finding type even if detail is truncated', () => {
  const a=lock({'node_modules/z':entry()});
  const b=lock({...Object.fromEntries(Array.from({length:201},(_,i)=>[`node_modules/a${i}`,entry('1',{hasInstallScript:true})])), 'node_modules/z':entry('1.0.0',{integrity:'different'})});
  const r=compare(a,b);
  assert.equal(r.findings.length,202);
  const report=formatReport(r);
  assert.match(report,/integrity-changed: 1/);
  assert.match(report,/install-script: 201/);
  assert.match(report,/2 more findings omitted/);
});
