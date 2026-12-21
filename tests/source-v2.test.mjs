import test from 'node:test';
import assert from 'node:assert/strict';
import { loadV2Contract } from '../scripts/lib/source-v2-contract.mjs';
import { extractV2Features, extractV2Candidates, validateV2Model, predictV2Vector, normalizeV2Source } from '../src/source-v2.js';
import { scanWithSourceV2 } from '../src/source-v2-hybrid.js';
import { maskedScanReport, scanReportCSV } from '../src/scanner.js';
const {spec, extractorSha256} = await loadV2Contract();
const features = (value, context={}) => extractV2Features(value,context,spec);
const candidates = (content, name='test.py', language='Python') => extractV2Candidates({content,name,language},spec);
// Hand-authored arithmetic fixture. No fitting/training occurs in any test.
function arithmeticFixture() {
  const tree = {children_left:[1,-1,-1],children_right:[2,-1,-1],feature:[10,-2,-2],threshold:[0.5,-2,-2],value:[[0.5,0.5],[0.75,0.25],[0.25,0.75]]};
  return {format_version:2,schema_id:spec.schema_id,extractor_sha256:extractorSha256,trained:true,ready_for_browser:true,
    approval:{trainingApproved:true},sklearn_version:'1.6.1',input_dtype:'float32',features:spec.features,classes:[0,1],
    n_estimators:200,calibrated:false,trees:Array.from({length:200},()=>structuredClone(tree))};
}
test('new schema is explicitly incompatible with legacy 14 columns',()=>{
  assert.equal(spec.legacy_compatible,false);assert.equal(spec.features.length,16);
  assert.equal(extractorSha256.length,64);
  assert.throws(()=>validateV2Model({features:Array(14)},spec,extractorSha256));
});
test('exact independent ASCII vector and empty vector',()=>{
  assert.deepEqual(features('Aa11! '),[Math.log(7),5/6,2/6,1/6,1/6,1/6,1/6,0,2/6,0,0,0,0,0,0,0]);
  assert.deepEqual(features(''),Array(16).fill(0));
});
test('Unicode code points, whitespace, raw escapes, CR normalization',()=>{
  const v=features('\u{1f600}\u{1f600}\u03bb\t\n');
  assert.equal(v[0],Math.log1p(5));assert.equal(v[1],4/5);assert.equal(v[7],3/5);assert.equal(v[8],2/5);assert.equal(v[9],1);
  assert.equal(features('\\n')[9],0);assert.equal(normalizeV2Source('a\r\nb\rc'),'a\nb\nc');
  assert.throws(()=>normalizeV2Source('a\0b'));
});
for (const [source,assignment,comparison,runtime] of [
  ['password = "TestOnly29!"',1,0,0],['password == "TestOnly29!"',0,1,0],
  ['password.equals("TestOnly29!")',0,1,0],['"TestOnly29!" === password',0,1,0],
  ['password_hint = "TestOnly29!"',0,0,0],['os.getenv("PASSWORD")',0,0,1],
  ['"Authorization": "Bearer abcdefghijklmno"',1,0,0]
]) test(`context flags: ${source}`,()=>{
  const c=candidates(source).candidates.at(-1);assert.ok(c);
  assert.deepEqual([c.features[10],c.features[11],c.features[15]],[assignment,comparison,runtime]);
});
test('provider, database, PEM, runtime flags are explicit',()=>{
  assert.equal(features('AKIA'+'A'.repeat(16))[12],1);
  assert.equal(features('eyJ'+'A'.repeat(8)+'.'+'B'.repeat(8)+'.'+'C'.repeat(8))[12],1);
  assert.equal(features('postgresql://demo:fake@localhost/db')[13],1);
  assert.equal(features('https://demo:fake@localhost/db')[13],0);
  assert.equal(features('-----BEGIN PRIVATE KEY-----\nfake\n-----END PRIVATE KEY-----')[14],1);
  assert.equal(features('${PASSWORD}')[15],1);
  assert.equal(features('process.env.PASSWORD')[15],1);
});
test('source spans preserve UTF16 and raw values without evaluation',()=>{
  const source='// \u{1f600}\r\npassword="A\\nB"; const name="cedar";';
  const out=candidates(source);assert.equal(out.candidates.length,2);
  assert.equal(out.candidates[0].value,'A\\nB');assert.equal(out.candidates[0].line,2);
  assert.equal(out.candidates[0].column,11);assert.equal(out.candidates[0].features[9],0);
  assert.equal(candidates('{"password":"fake"}','a.json','JSON').candidates.length,1);
  assert.equal(candidates('PASSWORD=1234\nTHEME=cedar','.env','ENV').candidates.length,2);
});
test('limits and malformed/binary inputs fail visibly',()=>{
  assert.throws(()=>candidates('a'.repeat(1048577)));
  assert.equal(candidates('password="'+'a'.repeat(65537)+'"').truncated,true);
  assert.equal(candidates(Array.from({length:2001},(_,i)=>`x${i}="v${i}"`).join('\n')).truncated,true);
});
test('manual arithmetic trees: float32 input, probability averaging, tie class zero',()=>{
  const m=arithmeticFixture();validateV2Model(m,spec,extractorSha256);
  const x=Array(16).fill(0);x[10]=0.50000000001;
  assert.equal(predictV2Vector(m,x).probabilities[1],0.25);
  x[10]=1;assert.equal(predictV2Vector(m,x).class,1);
  const tie={trees:[{children_left:[-1],value:[[0.5,0.5]]}]};
  assert.equal(predictV2Vector(tie,x).class,0);
  assert.throws(()=>predictV2Vector(m,Array(14).fill(0)));
});
test('model activation rejects digest drift, cycles, invalid distributions and missing approval',()=>{
  for (const mutate of [m=>m.extractor_sha256='different',m=>m.approval.trainingApproved=false,
    m=>m.trees[0].children_left[0]=0,m=>m.trees[0].value[0]=[1,1],m=>m.ready_for_browser=false]) {
    const m=arithmeticFixture();mutate(m);assert.throws(()=>validateV2Model(m,spec,extractorSha256));
  }
});
test('untrained pipeline prepares features without claiming predictions or exposing raw source',()=>{
  const secret='FabricatedOnly97!';const files=[{id:'a',name:'a.py',language:'Python',content:`password="${secret}"`}];
  const out=scanWithSourceV2(files,spec,extractorSha256);
  assert.equal(out.modelAppliedToSource,false);assert.equal(out.sourcePreprocessing.candidatesPrepared,1);
  assert.equal(out.sourcePreprocessing.candidatesClassified,0);assert.equal(out.findings[0].modelProbability,null);
  assert.ok(!JSON.stringify(out).includes(secret));assert.ok(!JSON.stringify(maskedScanReport(out)).includes(secret));
});
test('optional hybrid wiring: hand-authored fixture scores exact rule span and masked reports',()=>{
  const out=scanWithSourceV2([{id:'a',name:'a.py',language:'Python',content:'password="FabricatedOnly97!"'}],spec,extractorSha256,arithmeticFixture());
  assert.equal(out.modelAppliedToSource,true);assert.equal(out.findings[0].modelProbability,0.75);
  assert.equal(maskedScanReport(out).findings[0].modelProbability,0.75);
  assert.ok(scanReportCSV(out).includes('0.75'));
});
test('optional hybrid union handles model-only positives without dropping rule findings',()=>{
  const model=arithmeticFixture();
  for (const tree of model.trees) tree.value=[[0.5,0.5],[0.25,0.75],[0.75,0.25]];
  const out=scanWithSourceV2([{id:'a',name:'a.py',language:'Python',content:'title="FabricatedCedar"\npassword="FabricatedOnly97!"'}],spec,extractorSha256,model);
  assert.equal(out.findings.length,2);
  assert.equal(out.findings.find(f=>f.ruleId==='source-v2-model').maskedValue,'[REDACTED]');
  assert.equal(out.findings.find(f=>f.category==='Password').modelPrediction,0);
  assert.ok(!JSON.stringify(out).includes('FabricatedCedar'));
});
