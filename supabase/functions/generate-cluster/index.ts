import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Upload a base64 data-URI image to the public blog-images Storage bucket and
// return its public URL, so the database never stores a multi-megabyte data URI.
// If the input is already an http(s) URL it is returned unchanged (idempotent).
// deno-lint-ignore no-explicit-any
async function hostImage(supa: any, dataUri: string, key: string): Promise<string | null> {
  if (!dataUri) return null;
  if (/^https?:\/\//i.test(dataUri)) return dataUri;
  if (!dataUri.startsWith('data:') || !dataUri.includes(',')) return null;
  const header = dataUri.slice(5, dataUri.indexOf(','));
  const mime = (header.split(';')[0] || 'image/png').toLowerCase();
  const ext = (mime.split('/')[1] || 'png').replace('jpeg', 'jpg').replace(/[^a-z0-9]/g, '') || 'png';
  const b64 = dataUri.split(',')[1];
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
  try { await supa.storage.createBucket('blog-images', { public: true }); } catch (_e) { /* exists */ }
  const path = `${key}.${ext}`;
  const { error: upErr } = await supa.storage
    .from('blog-images')
    .upload(path, bytes, { contentType: mime, upsert: true });
  if (upErr) throw new Error(`storage upload failed: ${upErr.message}`);
  const { data: pub } = supa.storage.from('blog-images').getPublicUrl(path);
  return pub?.publicUrl ?? null;
}

// Editorial photo style for every blog and website image (Dr. Deanna directive 2026-12-02):
// real people, real objects, natural light, magazine feel, nothing that looks AI made.
const EDITORIAL_STYLE = 'Shot like a feature in a business magazine: real people and real objects in a real workplace, natural window light, candid and unposed, shallow depth of field, true to life skin texture and color, slightly imperfect and human. When people appear they are predominantly people of color. No text, no words, no logos, no illustration, no 3D render, no gradients, no glossy or plastic look, no futuristic glow.';

// Image generation runs directly on Google's Gemini API (no Lovable gateway).
// Tries the newest image model first and falls back when a model is not available on this key.
const GEMINI_IMAGE_MODELS = ['gemini-3.1-flash-image', 'gemini-3.1-flash-image-preview', 'gemini-2.5-flash-image'];
async function geminiImage(apiKey: string, prompt: string): Promise<{ dataUri: string | null; status: number; error?: string }> {
  let lastStatus = 0;
  let lastError = '';
  for (const model of GEMINI_IMAGE_MODELS) {
    const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      signal: AbortSignal.timeout(25000),
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
      }),
    });
    lastStatus = resp.status;
    if (!resp.ok) {
      lastError = (await resp.text()).slice(0, 900);
      console.error('Gemini image error:', model, resp.status, lastError);
      if (resp.status === 404 || resp.status === 400 || resp.status === 429) continue; // model not available or out of quota here, try the next one
      return { dataUri: null, status: resp.status, error: lastError };
    }
    const data = await resp.json();
    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const hit = parts.find((p: any) => p.inlineData?.data || p.inline_data?.data);
    const inline = hit?.inlineData ?? hit?.inline_data;
    if (inline?.data) {
      return { dataUri: `data:${inline.mimeType ?? inline.mime_type ?? 'image/png'};base64,${inline.data}`, status: 200 };
    }
    lastError = 'no image in response';
  }
  return { dataUri: null, status: lastStatus || 500, error: lastError };
}

declare const EdgeRuntime: { waitUntil(task: Promise<unknown>): void };

// One bounded task per invocation. The next task starts in its own runtime.
// A database lease serializes callers; deterministic row IDs make replay harmless.
const REFERENCES = [
  { title: 'NIST: Customers', url: 'https://www.nist.gov/baldrige/self-assessing/improvement-tools/foundations-successful-business/customers', supports: 'Customer listening and ongoing relationships matter. This is guidance, not proof of a numerical retention lift.' },
  { title: 'Google Calendar API: Reminders', url: 'https://developers.google.com/workspace/calendar/api/concepts/reminders', supports: 'Calendar API supports configurable event reminders. User reminders are private, not automatic reminders sent to every attendee.' },
  { title: 'Microsoft Forms and Power Automate', url: 'https://learn.microsoft.com/en-us/power-automate/forms/overview', supports: 'Microsoft documents response-triggered flows and retrieving submitted form answers. Connector and account requirements apply.' },
];
const clean = (s: unknown) => String(s || '').replace(/\s*[—–]\s*/g, ', ').replace(/,\s*,/g, ',').trim();
async function stableId(value: string): Promise<string> {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  b[6] = (b[6] & 15) | 80; b[8] = (b[8] & 63) | 128;
  const h = Array.from(b.slice(0,16), n => n.toString(16).padStart(2,'0')).join('');
  return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
}
// Same existing editor checklist, not a Google ranking or site performance score.
function articleScore(p: any): number {
  let s = 0;
  if (p.title?.length > 0 && p.title.length <= 60) s += 10;
  if (p.title?.includes('?') || /\d{4}/.test(p.title || '')) s += 10;
  if (p.meta_description?.length >= 120 && p.meta_description.length <= 160) s += 15;
  if ((p.content?.match(/##\s/g) || []).length >= 3) s += 10;
  if ((p.content?.match(/###\s/g) || []).length >= 2) s += 10;
  if (p.content?.length >= 800) s += 10;
  s += p.citations?.length >= 3 ? 15 : p.citations?.length ? 5 : 0;
  if (p.tags?.length >= 3) s += 5;
  if (p.category) s += 5;
  if (p.funnel_stage) s += 10;
  return s;
}
function referencesIn(content: string, references = REFERENCES) {
  return references.filter(r => content.includes(`](${r.url})`)).map(({title,url})=>({title,url}));
}
async function checked(query: any) { const r = await query; if(r.error) throw new Error(r.error.message); return r.data; }
async function saveProgress(db: any, cluster: any, token: string, progress: any, status: string) {
  const rows = await checked(db.from('content_clusters').update({progress,status}).eq('id',cluster.id).eq('progress->_worker->>token',token).select('id'));
  if (!rows?.length) throw new Error('Worker lease lost');
}
async function generatePost(db: any, key: string, cluster: any, master: string, slot: any, index: number) {
  const stage = index <= 3 ? 'TOFU' : index <= 5 ? 'MOFU' : 'BOFU';
  const references = /onboard/i.test(cluster.topic+' '+cluster.primary_keyword) ? REFERENCES : [];
  const approved = await checked(db.from('approved_sources').select('pattern,match_type').eq('status','approved'));
  const prompt = `${master}\nWrite ONE distinct article for ANAMECHI Marketing. Topic ${cluster.topic}. Audience ${cluster.target_audience}. Question ${slot.question}. Angle ${slot.angle}. Stage ${stage}. ${index===1?'1200 to 1800':'500 to 800'} words. Direct answer first, question H2 headings, only use H3 where useful, a 40 to 60 word summary and prose author attribution. No proprietary steps. No fabricated research, percentages, timelines, quotes, guarantees or generalizations such as churn is rarely caused by poor service. Present strategic judgments as judgments and distinguish possibility from guaranteed results.\nIf verified source pages are supplied, use 2 or 3 of them ONLY, each adjacent to the narrow claim it supports. Do not cite any homepages or invent links. Do not use sources to imply studies they do not contain. Source summaries: ${JSON.stringify(references)}. When no curated pages are supplied, cite only specific supporting pages on the approved domains ${JSON.stringify(approved)}. Never use a homepage or a guessed study. If evidence is unavailable, present a qualified analytical observation without attribution or numerical promises. Keep each source explanation under 25 words. No other external citations.\nNo dashes as punctuation, no contractions, no word free. Brand rule business owners. Do not invent offers, prices or URLs. Close with a simple invitation to contact ANAMECHI, not an unverified offer. Title should naturally be a question under 60 characters where possible, meta description150 to160 characters, 4 to8 tags. Content field prose markdown only, no FAQ/schema/code. Return3 to5 FAQs only in faqs.`;
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', {
    method:'POST', signal:AbortSignal.timeout(55000), headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},
    body:JSON.stringify({model:'gemini-3.6-flash',messages:[{role:'system',content:prompt},{role:'user',content:`Answer ${slot.question}. Other cluster questions to avoid: ${(cluster.progress._plan || []).filter((x:any)=>x.postId!==slot.postId).map((x:any)=>x.question).join(' | ')}. Return JSON title,slug,content,excerpt,meta_description,tags,faqs.`}],response_format:{type:'json_object'}})
  });
  if(!r.ok) throw new Error(`Article API HTTP ${r.status}`);
  const result=JSON.parse((await r.json()).choices[0].message.content);
  let content=clean(result.content).replace(/```json[\s\S]*?```/gi,'');
  if(content.length<2500 || !Array.isArray(result.faqs) || result.faqs.length<3) throw new Error('Article content or FAQ validation failed');
  const links=Array.from(content.matchAll(/\]\((https?:\/\/[^)]+)\)/g),m=>m[1]);
  for(const url of links) {
    if(references.some(x=>x.url===url)) continue;
    const u=new URL(url);
    const allowed=approved.some((a:any)=>a.match_type==='suffix'?u.hostname.endsWith(a.pattern):(u.hostname===a.pattern||u.hostname.endsWith('.'+a.pattern)));
    if(u.protocol!=='https:'||u.pathname==='/'||!allowed) throw new Error('Unapproved source or homepage citation');
    const source=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(5000)});
    await source.body?.cancel();
    if(source.status!==200) throw new Error('Source page must be checked before saving');
  }
  const missing=references.filter(r=>!content.includes(`](${r.url})`));
  if(missing.length) content+='\n\n## Which capabilities are documented?\n\n'+missing.map(r=>`${r.supports} [${r.title}](${r.url})`).join('\n\n');
  const citations=Array.from(content.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g),m=>({title:m[1],url:m[2]})).filter((x,i,a)=>a.findIndex(y=>y.url===x.url)===i);
  const author=await checked(db.from('authors').select('id').limit(1).single());
  const title=clean(result.title); const slug=`${String(result.slug||title).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,80)}-${slot.postId.slice(0,8)}`;
  const post:any={id:slot.postId,title,slug,content,excerpt:clean(result.excerpt).slice(0,250),meta_description:clean(result.meta_description),tags:result.tags||[],category:'AI Marketing Systems',author_id:author.id,funnel_stage:stage,status:'draft',group_id:cluster.id,language:'en',hreflang:'en',reading_time:Math.ceil(content.split(/\s+/).length/200),citations,
    schema_data:{'@context':'https://schema.org','@graph':[{'@type':'BlogPosting',headline:title,description:clean(result.meta_description),author:{'@type':'Person',name:'Dr. Deanna Romulus'}},{'@type':'FAQPage',mainEntity:result.faqs.map((f:any)=>({'@type':'Question',name:clean(f.question),acceptedAnswer:{'@type':'Answer',text:clean(f.answer)}}))}]}};
  post.seo_score=articleScore(post);
  // Immutable insert. A replay never overwrites a saved or owner-edited article.
  await checked(db.from('blog_posts').upsert(post,{onConflict:'id',ignoreDuplicates:true}));
}
async function finishAssets(db:any,key:string,cluster:any,slot:any) {
  const post=await checked(db.from('blog_posts').select('*').eq('id',slot.postId).single());
  if(!post.featured_image_url) {
    const img=await geminiImage(key,`Editorial photograph for an article titled "${post.title}". ${EDITORIAL_STYLE}`);
    if(!img.dataUri) throw new Error(`Image API failed (${img.status})`);
    const url=await hostImage(db,img.dataUri,`cluster/${post.slug}`);
    if(!url?.startsWith('https://')) throw new Error('Hosted image required');
    await checked(db.from('blog_posts').update({featured_image_url:url,image_alt_text:`Service business team discussing ${cluster.primary_keyword}`.slice(0,120)}).eq('id',post.id).is('featured_image_url',null));
  }
  const faqs=(post.schema_data?.['@graph']||[]).find((x:any)=>x['@type']==='FAQPage')?.mainEntity||[];
  if(faqs.length) {
    const existing=await checked(db.from('qa_articles').select('id').eq('source_blog_id',post.id));
    // Legacy articles already have QAs. New ones use deterministic IDs for crash recovery.
    const rows=await Promise.all(faqs.map(async(f:any,i:number)=>({id:await stableId(`${post.id}:qa:${i}`),question:f.name,answer:f.acceptedAnswer.text,slug:`${post.slug}-faq-${i+1}`,status:'draft',group_id:cluster.id,source_blog_id:post.id,language:'en',hreflang:'en'})));
    if(!existing.length || existing.every((x:any)=>rows.some(y=>y.id===x.id))) await checked(db.from('qa_articles').upsert(rows,{onConflict:'id',ignoreDuplicates:true}));
  }
}
async function finalizeLinks(db:any,cluster:any,plan:any[]) {
  const posts=await checked(db.from('blog_posts').select('id,title,slug,funnel_stage,featured_image_url').eq('group_id',cluster.id));
  if(posts.length!==6 || plan.some(x=>!posts.some((p:any)=>p.id===x.postId && p.featured_image_url))) throw new Error('Six saved articles and hosted images required');
  const bofu=posts.find((x:any)=>x.id===plan[5].postId); const mofu=posts.find((x:any)=>x.id===plan[3].postId);
  if(!bofu||!mofu) throw new Error('Planned funnel articles missing');
  const pairs:any[]=[];
  for(const p of posts) if(p.id!==bofu.id) pairs.push([p,bofu],[bofu,p]);
  for(const p of posts.filter((x:any)=>x.funnel_stage==='TOFU')) pairs.push([p,mofu]);
  const existing=await checked(db.from('internal_links').select('source_post_id,target_post_id').in('source_post_id',posts.map((p:any)=>p.id)).eq('link_type','cluster'));
  for(const [a,b] of pairs) if(!existing.some((x:any)=>x.source_post_id===a.id&&x.target_post_id===b.id)) await checked(db.from('internal_links').upsert({id:await stableId(`cluster-link:${a.id}:${b.id}`),source_post_id:a.id,target_post_id:b.id,target_url:`/blog/${b.slug}`,anchor_text:b.title,link_type:'cluster',funnel_direction:`${a.funnel_stage}->${b.funnel_stage}`,is_valid:true},{onConflict:'id',ignoreDuplicates:true}));
}
async function runBatch(db:any,key:string,cluster:any,token:string,autoContinue:boolean) {
  const progress:any={...(cluster.progress||{})};
  try {
    const settings=await checked(db.from('site_settings').select('*').limit(1).single());
    const master=[settings.master_prompt,settings.brand_voice,settings.eeat_authority_block,settings.anti_hallucination_rules].filter(Boolean).join('\n\n');
    if(!progress._plan) {
      const saved=await checked(db.from('blog_posts').select('id,title').eq('group_id',cluster.id).order('created_at'));
      if(saved.length>6) throw new Error('More than six legacy articles: manual reconciliation required');
      const other=await checked(db.from('blog_posts').select('title').neq('group_id',cluster.id).limit(500));
      const plan=await planCluster(key,master,{...cluster,resumeTitles:saved.map((p:any)=>p.title)},other.map((p:any)=>p.title));
      progress._plan=await Promise.all(plan.map(async(a:any,i:number)=>({...a,question:saved[i]?.title||a.question,postId:saved[i]?.id||await stableId(`${cluster.id}:article:${i+1}`)})));
      progress._version=2;
      for(let i=0;i<saved.length;i++) progress[`article_${i+1}`]='complete';
      delete progress.failure_reason;
    } else {
      const plan=progress._plan; cluster.progress=progress;
      // Trust durable rows, not a stale progress badge.
      const saved=await checked(db.from('blog_posts').select('id,featured_image_url').eq('group_id',cluster.id));
      const next=plan.findIndex((s:any)=>!saved.some((p:any)=>p.id===s.postId&&p.featured_image_url) || progress[`article_${plan.indexOf(s)+1}`]!=='complete');
      if(next>=0) {
        const slot=plan[next]; progress[`article_${next+1}`]='generating';
        await saveProgress(db,cluster,token,progress,'generating');
        if(!saved.some((p:any)=>p.id===slot.postId)) await generatePost(db,key,cluster,master,slot,next+1);
        await finishAssets(db,key,cluster,slot);
        progress[`article_${next+1}`]='complete';
      }
    }
    const complete=progress._plan.every((_:any,i:number)=>progress[`article_${i+1}`]==='complete');
    if(complete) await finalizeLinks(db,cluster,progress._plan);
    progress._worker={token,lease_until:new Date(0).toISOString()}; delete progress._error;
    await saveProgress(db,cluster,token,progress,complete?'complete':'generating');
    if(!complete&&autoContinue) {
      const r=await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/generate-cluster`,{method:'POST',signal:AbortSignal.timeout(10000),headers:{Authorization:`Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`,'Content-Type':'application/json'},body:JSON.stringify({clusterId:cluster.id})});
      if(!r.ok) throw new Error(`Continuation HTTP ${r.status}`);
    }
  } catch(e) {
    progress._error=e instanceof Error?e.message:'Generation failed';
    for(let i=1;i<=6;i++) if(progress[`article_${i}`]==='generating') progress[`article_${i}`]='error';
    progress._worker={token,lease_until:new Date(0).toISOString()};
    // Existing dashboard exposes Generate on draft: it now safely RESUMES saved work.
    await saveProgress(db,cluster,token,progress,'draft');
    console.error('Cluster paused safely:',progress._error);
  }
}
serve(async(req)=>{
  if(req.method==='OPTIONS')return new Response(null,{headers:corsHeaders});
  const json=(body:any,status=200)=>new Response(JSON.stringify(body),{status,headers:{...corsHeaders,'Content-Type':'application/json'}});
  try {
    const {clusterId,autoContinue=true}=await req.json();
    if(typeof clusterId!=='string'||!/^[0-9a-f-]{36}$/i.test(clusterId)) return json({error:'Valid clusterId required'},400);
    const key=Deno.env.get('GEMINI_API_KEY'); if(!key)throw new Error('GEMINI_API_KEY not configured');
    const db=createClient(Deno.env.get('SUPABASE_URL')||'',Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'');
    const token=crypto.randomUUID();
    const cluster=await checked(db.rpc('claim_cluster_generation',{p_cluster_id:clusterId,p_token:token}));
    if(!cluster)return json({success:true,status:'already_running'},202);
    EdgeRuntime.waitUntil(runBatch(db,key,cluster,token,autoContinue!==false));
    return json({success:true,status:'queued',clusterId},202);
  } catch(e) {console.error('Cluster request failed');return json({error:e instanceof Error?e.message:'Request failed'},500);}
});

// ---- Cluster planning (2026-12-06, Zel; ported from drromulusmba commit 7b0f4d6) ----
type Assignment = { question: string; angle: string };
const normTitle = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

// deno-lint-ignore no-explicit-any
async function planCluster(apiKey: string, masterPrompt: string, cluster: any, existingTitles: string[]): Promise<Assignment[]> {
  const sys = `${masterPrompt}\n\nYou are planning a content cluster for anamechimarketing.com. Never use the word "free". No dashes and no contractions.`;
  const user = `Existing articles to preserve EXACTLY as the first questions, in order: ${JSON.stringify(cluster.resumeTitles || [])}. Plan only distinct remaining questions after those fixed slots. Do not replace or re-answer their topics.\nTopic: ${cluster.topic}\nAudience: ${cluster.target_audience || 'service-based business owners'}\nPrimary keyword: ${cluster.primary_keyword}\n\nPlan 6 articles. Article 1 is the PILLAR: the broad question a business owner asks about this topic. Articles 2 to 6 each answer ONE different, specific follow-up question a business owner actually asks. Rules:\n- Every question must be clearly different in intent from every other one. No two articles may be rewrites of the same question or the same keyword.\n- Do not repeat or closely rephrase any of these existing page titles: ${existingTitles.slice(0, 80).join(' | ') || 'none'}\n- Articles 2 and 3 are awareness, 4 and 5 are comparison, 6 helps a reader decide on a next step.`;
  const existing = new Set(existingTitles.map(normTitle));
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', {
        method: 'POST',
        signal: AbortSignal.timeout(25000),
        headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'gemini-3.6-flash',
          messages: [{ role: 'system', content: sys }, { role: 'user', content: user }],
          tools: [{
            type: 'function',
            function: {
              name: 'plan_cluster',
              description: 'Return the 6 distinct article questions for the cluster',
              parameters: {
                type: 'object',
                properties: {
                  articles: { type: 'array', items: { type: 'object', properties: { question: { type: 'string' }, angle: { type: 'string' } }, required: ['question', 'angle'] } },
                },
                required: ['articles'],
                additionalProperties: false,
              },
            },
          }],
          tool_choice: { type: 'function', function: { name: 'plan_cluster' } },
        }),
      });
      if (!r.ok) { console.error(`plan attempt ${attempt}: API ${r.status}`); await new Promise((res) => setTimeout(res, 1500 * attempt)); continue; }
      const data = await r.json();
      const parsed = JSON.parse(data.choices[0].message.tool_calls[0].function.arguments);
      const items: Assignment[] = (parsed?.articles || []).map((a: { question?: string; angle?: string }) => ({ question: String(a?.question || '').trim(), angle: String(a?.angle || '').trim() }));
      if (items.length !== 6 || items.some((a) => !a.question)) { console.error(`plan attempt ${attempt}: need 6 questions`); continue; }
      const keys = items.map((a) => normTitle(a.question));
      const prefixes = keys.map((k) => k.split(' ').slice(0, 6).join(' '));
      if (new Set(keys).size !== 6 || new Set(prefixes).size !== 6 || keys.some((k) => existing.has(k))) {
        console.error(`plan attempt ${attempt}: duplicate or existing questions`);
        continue;
      }
      return items;
    } catch (e) {
      console.error(`plan attempt ${attempt} error:`, e);
    }
  }
  throw new Error('Could not plan 6 distinct questions for this cluster');
}
