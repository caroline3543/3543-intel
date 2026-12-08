import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const {transformSync}=createRequire(import.meta.url)('esbuild');

// The Edge Functions run on Deno, which CI does not have. The log-reason helpers are
// pure, so extract them from the source and execute them as written.
function helper(file,start,end){
  const source=readFileSync(new URL(file,import.meta.url),'utf8');
  const from=source.indexOf(start),to=source.indexOf(end,from)+end.length;
  assert.ok(from>=0&&to>from,'helper present in '+file);
  return new Function(transformSync(source.slice(from,to),{loader:'ts'}).code+';return safeReason;')();
}
const bridge=helper('../supabase/functions/caroline3573/index.ts','function safeReason','\n}\n');
const worker=helper('../supabase/functions/caroline3573-membership-worker/index.ts','const safeReason','\n};\n');
const hostile=new Error('connect ECONNREFUSED db.example.supabase.co user=postgres password=hunter2 Bearer wos_abc123');

test('edge function failure reasons come from a fixed vocabulary and never echo the error text',()=>{
  for(const reason of [bridge,worker]){
    assert.equal(reason(hostile),'other');
    assert.equal(reason(new TypeError('fetch failed https://x?key=wos_zzz')),'network');
    assert.equal(reason(new DOMException('slow','TimeoutError')),'provider_timeout');
    assert.equal(reason('not an error'),'other');
  }
  assert.equal(bridge(new Error('Provider usage HTTP 401')),'provider_usage_http_401');
  assert.equal(worker(new Error('Provider HTTP 429')),'provider_http_429');
  assert.equal(bridge(new Error('Provider usage HTTP 401; key=wos_leak')),'other','a decorated message is not trusted');
});

test('the silent budget-check catch now logs and returns a category',()=>{
  const source=readFileSync(new URL('../supabase/functions/caroline3573/index.ts',import.meta.url),'utf8');
  assert.match(source,/event:"shared_budget_check_failed",reason:safeReason\(e\)/);
  assert.match(source,/category:"budget_unavailable"/);
});
