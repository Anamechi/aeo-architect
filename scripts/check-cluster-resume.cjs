const fs=require('fs'),vm=require('vm'),assert=require('assert/strict'),ts=require('typescript');
const source=fs.readFileSync('supabase/functions/generate-cluster/index.ts','utf8').replace(/^import .*?;\n/gm,'');
let calls=0,crash=false;
const refs=['https://www.nist.gov/baldrige/self-assessing/improvement-tools/foundations-successful-business/customers','https://developers.google.com/workspace/calendar/api/concepts/reminders','https://learn.microsoft.com/en-us/power-automate/forms/overview'];
const tables={approved_sources:[{pattern:'.gov',match_type:'suffix',status:'approved'},{pattern:'learn.microsoft.com',match_type:'exact',status:'approved'},{pattern:'developers.google.com',match_type:'exact',status:'approved'}],blog_posts:[],qa_articles:[],internal_links:[],authors:[{id:'author'}],site_settings:[{master_prompt:'policy'}],content_clusters:[]};
function db() {
 return {
  from(table) {
   let mode='select',payload,ignore=false,filters=[],single=false;
   const q={
    select(){return q},
    eq(k,v){filters.push(r=>k==='progress->_worker->>token'?r.progress?._worker?.token===v:r[k]===v);return q},
    neq(k,v){filters.push(r=>r[k]!==v);return q},
    is(k,v){return q.eq(k,v)},in(k,v){filters.push(r=>v.includes(r[k]));return q},
    order(){return q},limit(){return q},single(){single=true;return q},
    update(p){mode='update';payload=p;return q},
    upsert(p,o){mode='upsert';payload=p;ignore=o.ignoreDuplicates;return q},
    then(resolve){
     let rows=tables[table].filter(r=>filters.every(f=>f(r)));
     if(mode==='upsert') {
      for(const p of Array.isArray(payload)?payload:[payload]) {
       const old=tables[table].find(r=>r.id===p.id);
       if(!old)tables[table].push({...((table==='blog_posts')?{featured_image_url:null}:{}),...structuredClone(p)});else if(!ignore)Object.assign(old,structuredClone(p));
      }
      rows=[];
     }
     if(mode==='update') for(const r of rows)Object.assign(r,structuredClone(payload));
     resolve({data:structuredClone(single?rows[0]:rows),error:null});
    }
   };
   return q;
  },
  storage:{createBucket:async()=>({}),from(){return {upload:async()=>({}),getPublicUrl:()=>({data:{publicUrl:'https://test/image.jpg'}})}}}
 };
}
const context=vm.createContext({Response,Request,AbortSignal,TextEncoder,Uint8Array,atob,crypto:require('crypto').webcrypto,console,Date,EdgeRuntime:{waitUntil(){}},Deno:{env:{get:()=>''}},serve(){},setTimeout:fn=>fn(),fetch:async()=>{calls++; if(crash)throw Error('network interrupted'); return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({title:'How Do You Compare Onboarding Systems?',slug:'compare-onboarding',content:'## What matters?\n'+('A clear handoff helps business owners assess delivery readiness. '.repeat(65))+refs.map((r,i)=>`[Source ${i}](${r})`).join(' '),excerpt:'Compare onboarding systems.',meta_description:'x'.repeat(155),tags:['a','b','c'],faqs:[1,2,3].map(n=>({question:'Question '+n,answer:'Answer '+n}))})}}]}),{status:200})}});
vm.runInContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText+'\nglobalThis.api={runBatch,stableId,generatePost,finishAssets,articleScore};',context);
(async()=>{const a=context.api;assert.equal(await a.stableId('same'),await a.stableId('same'));assert.notEqual(await a.stableId('same'),await a.stableId('different'));
const plan=await Promise.all([1,2,3,4,5,6].map(async i=>({question:'Distinct question '+i,angle:'angle',postId:await a.stableId('article'+i)})));
for(let i=0;i<4;i++)tables.blog_posts.push({id:plan[i].postId,title:'Preserve '+i,content:'Original '+i,slug:'existing-'+i,featured_image_url:'https://test/existing.jpg',funnel_stage:i<3?'TOFU':'MOFU',group_id:'cluster',status:'draft'});
let c={id:'cluster',topic:'Onboarding',progress:{_plan:plan,_worker:{token:'token'},article_1:'complete',article_2:'complete',article_3:'complete',article_4:'complete'}};tables.content_clusters.push(c);
const before=JSON.stringify(tables.blog_posts);
// Crash after text insert, before image. Retry must preserve that text and repair only missing assets.
await a.generatePost(db(),'fixture',c,'policy',plan[4],5);const firstText=tables.blog_posts[4].content;
const originalFetch=context.fetch;context.fetch=async()=>{calls++;return new Response(JSON.stringify({candidates:[{content:{parts:[{inlineData:{mimeType:'image/jpeg',data:'aGVsbG8='}}]}}]}),{status:200})};
await a.runBatch(db(),'fixture',structuredClone(c),'token',false);
assert.equal(tables.blog_posts.length,5);assert.equal(tables.blog_posts[4].content,firstText);assert.deepEqual(tables.blog_posts.slice(0,4),JSON.parse(before));assert.equal(tables.qa_articles.length,3);
const afterCalls=calls;await a.finishAssets(db(),'fixture',c,plan[4]);assert.equal(tables.qa_articles.length,3);assert.equal(calls,afterCalls);
// Replaying a completed slot never generates a second article. Complete sixth through a fresh invocation.
context.fetch=originalFetch;await a.generatePost(db(),'fixture',c,'policy',plan[5],6);context.fetch=async()=>new Response(JSON.stringify({candidates:[{content:{parts:[{inlineData:{mimeType:'image/jpeg',data:'aGVsbG8='}}]}}]}),{status:200});
await a.runBatch(db(),'fixture',structuredClone(c),'token',false);assert.equal(tables.blog_posts.length,6);assert.equal(c.status,'complete');assert.equal(tables.qa_articles.length,6);assert.equal(tables.internal_links.length,13);
const linkCount=tables.internal_links.length;tables.blog_posts.reverse();await a.runBatch(db(),'fixture',structuredClone(c),'token',false);assert.equal(tables.internal_links.length,linkCount);assert.equal(tables.blog_posts.length,6);assert.ok(tables.blog_posts.every(p=>p.status==='draft'));
// A lost lease prevents stale worker state commits.
const stale=structuredClone(c);tables.content_clusters[0].progress._worker.token='newer';await assert.rejects(()=>a.runBatch(db(),'fixture',stale,'token',false),/lease lost/);
console.log('PASS: deterministic IDs, partial text recovery, unchanged legacy rows, image-only retry, QA replay, six-post completion, thirteen deduplicated links, complete replay, draft-only saves and lease loss.');})().catch(e=>{console.error(e);process.exit(1)});
