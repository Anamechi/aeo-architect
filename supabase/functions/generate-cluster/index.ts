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

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const { clusterId } = await req.json();
    const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY');
    if (!GEMINI_API_KEY) throw new Error('GEMINI_API_KEY not configured');

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    );

    // Fetch cluster
    const { data: cluster, error: clusterErr } = await supabaseClient
      .from('content_clusters')
      .select('*')
      .eq('id', clusterId)
      .single();
    if (clusterErr || !cluster) throw new Error('Cluster not found');

    // Fetch site settings for Master Prompt
    const { data: settings } = await supabaseClient
      .from('site_settings')
      .select('*')
      .limit(1)
      .single();

    // Update status to generating
    await supabaseClient.from('content_clusters').update({ status: 'generating' }).eq('id', clusterId);

    const masterPrompt = settings ? [
      settings.master_prompt,
      `Brand Voice: ${settings.brand_voice}`,
      `Mission: ${settings.mission_statement}`,
      `EEAT: ${settings.eeat_authority_block}`,
      `Speakable Rules: ${settings.speakable_rules}`,
      `FAQ Rules: ${settings.faq_rules}`,
      `Anti-hallucination: ${settings.anti_hallucination_rules}`,
    ].filter(Boolean).join('\n\n') : '';

    // Author for attribution (EEAT)
    const { data: authorRow } = await supabaseClient.from('authors').select('id').limit(1).single();
    const authorId = authorRow?.id ?? null;

    // Strip em/en dashes so copy meets the brand rule and fewer articles are held by the gate
    const deDash = (s: string) => String(s || '').replace(/\s*[—–]\s*/g, ', ').replace(/,\s*,/g, ',').trim();

    // Collect created posts so we can build strategic internal links after generation
    const created: { id: string; slug: string; title: string; stage: string }[] = [];

    // Step 1 (2026-12-06, Zel): plan 6 DISTINCT questions (1 pillar + 5 supporting) so the
    // cluster never becomes six rewrites of one keyword. Checked against existing titles.
    const { data: existingRows } = await supabaseClient.from('blog_posts').select('title').limit(500);
    const existingTitles: string[] = (existingRows || []).map((r: { title: string }) => String(r.title || '')).filter(Boolean);
    let plan: Assignment[];
    try {
      plan = await planCluster(GEMINI_API_KEY, masterPrompt, cluster, existingTitles);
    } catch (planErr) {
      await supabaseClient.from('content_clusters').update({ status: 'error' }).eq('id', clusterId);
      throw planErr;
    }

    const stages = [
      { stage: 'TOFU', count: 3, desc: 'educational awareness content' },
      { stage: 'MOFU', count: 2, desc: 'solution comparison and evaluation content' },
      { stage: 'BOFU', count: 1, desc: 'decision-focused content with clear CTAs' },
    ];

    const progress: Record<string, string> = {};
    let articleIndex = 0;

    for (const { stage, count, desc } of stages) {
      for (let i = 0; i < count; i++) {
        articleIndex++;
        const key = `article_${articleIndex}`;
        progress[key] = 'generating';
        await supabaseClient.from('content_clusters').update({ progress }).eq('id', clusterId);

        try {
          const assignment = plan[articleIndex - 1];
          const others = plan.filter((_, j) => j !== articleIndex - 1);
          const isPillar = articleIndex === 1;
          const length = isPillar ? '1,200 to 1,800 words' : '500 to 800 words';
          const systemPrompt = `${masterPrompt}\n\nYou are writing article ${articleIndex} of 6 in a content cluster about "${cluster.topic}".\nFunnel Stage: ${stage} (${desc})\nPrimary Keyword: ${cluster.primary_keyword} (use naturally; do not force it into every heading)\nTarget Audience: ${cluster.target_audience || 'service-based business owners'}\nRole: ${isPillar ? 'the cluster PILLAR' : 'a SUPPORTING article'}\nTHIS ARTICLE ANSWERS ONE QUESTION: ${assignment.question}\nIts distinct angle: ${assignment.angle}\nOther articles in this cluster answer these questions. Do NOT answer them here; at most mention them in one line: ${others.map((o) => o.question).join(' | ')}\n\nThe "content" field must be ARTICLE PROSE ONLY (markdown), ${length}: start with a direct answer to the question, use question-based H2 headers, short paragraphs, a 40-60 word speakable summary, and an EEAT authority block written as prose.\nNever use the word "free". No dashes and no contractions.\nDo NOT put any JSON-LD, schema markup, code fence, "[ARTICLE SCHEMA]" label, or title or meta block inside content. The website adds all schema automatically.\nDo NOT put the FAQs inside content; return them only in the "faqs" field (3 to 5 question and answer pairs about THIS article's question only, none repeating another article's question).\nAlso return a meta_description of 150 to 160 characters, an excerpt of about 250 characters, and 4 to 8 topical tags.`;

          const userPrompt = `Write article ${articleIndex} of 6. Question: ${assignment.question}\nThe title must be different from every other article title in this cluster and from existing site titles.\n\nReturn the content in this JSON format:\n{"title": "...", "slug": "...", "content": "...", "excerpt": "...", "meta_description": "...", "tags": [...], "faqs": [{"question": "...", "answer": "..."}]}`;

          const response = await fetch('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${GEMINI_API_KEY}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              model: 'gemini-3.6-flash',
              messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt },
              ],
              tools: [{
                type: "function",
                function: {
                  name: "create_blog_post",
                  description: "Create a blog post with structured data",
                  parameters: {
                    type: "object",
                    properties: {
                      title: { type: "string" },
                      slug: { type: "string" },
                      content: { type: "string" },
                      excerpt: { type: "string" },
                      meta_description: { type: "string" },
                      tags: { type: "array", items: { type: "string" } },
                      faqs: { type: "array", items: { type: "object", properties: { question: { type: "string" }, answer: { type: "string" } }, required: ["question", "answer"] } },
                    },
                    required: ["title", "slug", "content", "excerpt", "meta_description", "tags", "faqs"],
                    additionalProperties: false,
                  },
                },
              }],
              tool_choice: { type: "function", function: { name: "create_blog_post" } },
            }),
          });

          if (!response.ok) {
            progress[key] = 'error';
            await supabaseClient.from('content_clusters').update({ progress }).eq('id', clusterId);
            continue;
          }

          const data = await response.json();
          const result = JSON.parse(data.choices[0].message.tool_calls[0].function.arguments);

          // Ensure unique slug
          const baseSlug = String(result.slug || result.title || 'post')
            .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 80);
          const slug = `${baseSlug}-${Date.now()}`;

          // Clean the body so it is prose only, then strip dashes for the brand rule.
          const cleanContent = deDash(String(result.content || '')
            .replace(/^\s*\[ARTICLE SCHEMA\][\s\S]*?(```|$)/i, '')
            .replace(/```json[\s\S]*?```/gi, '')
            .replace(/```[\s\S]*?@context[\s\S]*?```/gi, '')
            .replace(/^\s*\{[\s\S]*?@context[\s\S]*?\}\s*/i, '')
            .trim());
          const cleanTitle = deDash(result.title);

          // Populate every SEO field, with fallbacks so nothing is left empty
          const metaDescription = deDash((result.meta_description && String(result.meta_description).trim())
            || (result.excerpt && String(result.excerpt).trim())
            || cleanContent.replace(/[#*`>_]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 157));
          const excerpt = deDash((result.excerpt && String(result.excerpt).trim())
            || metaDescription).slice(0, 250);
          const tags = (Array.isArray(result.tags) && result.tags.length)
            ? result.tags
            : [cluster.primary_keyword].filter(Boolean);
          const category = cluster.category || 'AI Marketing Systems';
          const faqs = Array.isArray(result.faqs) ? result.faqs : [];

          // Best-effort featured image (image calls are I/O bound, so this does not hit CPU limits)
          let imageUrl: string | null = null;
          const imageAlt = `${cleanTitle} editorial photograph for ${cluster.primary_keyword}`.slice(0, 120);
          try {
            const generated = await geminiImage(GEMINI_API_KEY, `Editorial photograph for a business magazine article titled "${cleanTitle}" about ${cluster.primary_keyword} for service-based business owners. ${EDITORIAL_STYLE}`);
            imageUrl = generated.dataUri;
          } catch (_imgErr) {
            imageUrl = null;
          }

          // Host the generated image so the post stores a URL, not a data URI.
          // On any hosting failure, keep the data URI so the post still has an image.
          if (imageUrl) {
            try {
              const url = await hostImage(supabaseClient, imageUrl, `cluster/${slug}`);
              if (url) imageUrl = url;
            } catch (_hostErr) {
              /* keep the data URI as a fallback */
            }
          }

          // Build correct JSON-LD server-side (right domain + verified LinkedIn), stored in schema_data, never in the body
          const canonical = `https://anamechimarketing.com/blog/${slug}`;
          const schemaData = {
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "Article",
                "headline": cleanTitle,
                "description": metaDescription,
                "articleSection": stage,
                "inLanguage": "en",
                "mainEntityOfPage": { "@type": "WebPage", "@id": canonical },
                "author": { "@type": "Person", "name": "Dr. Deanna Romulus", "url": "https://anamechimarketing.com/", "sameAs": ["https://www.linkedin.com/in/deannaromulusmba"] },
                "publisher": { "@type": "Organization", "name": "ANAMECHI Marketing", "url": "https://anamechimarketing.com/" },
              },
              ...(faqs.length ? [{
                "@type": "FAQPage",
                "mainEntity": faqs.map((f: { question: string; answer: string }) => ({
                  "@type": "Question",
                  "name": f.question,
                  "acceptedAnswer": { "@type": "Answer", "text": f.answer },
                })),
              }] : []),
            ],
          };

          // Save blog post
          const { data: post } = await supabaseClient.from('blog_posts').insert({
            title: cleanTitle,
            slug,
            content: cleanContent,
            excerpt,
            meta_description: metaDescription,
            tags,
            category,
            author_id: authorId,
            featured_image_url: imageUrl,
            image_alt_text: imageUrl ? imageAlt : null,
            schema_data: schemaData,
            funnel_stage: stage,
            status: 'draft',
            group_id: clusterId,
            language: 'en',
            hreflang: 'en',
            reading_time: Math.ceil((cleanContent.split(/\s+/).length || 0) / 200),
          }).select('id').single();

          if (post) created.push({ id: post.id, slug, title: cleanTitle, stage });

          // Save QAs
          if (post && faqs.length) {
            const qaInserts = faqs.map((faq: { question: string; answer: string }) => ({
              question: faq.question,
              answer: faq.answer,
              slug: `${slug}-faq-${Math.random().toString(36).slice(2, 8)}`,
              status: 'draft',
              group_id: clusterId,
              source_blog_id: post.id,
              language: 'en',
              hreflang: 'en',
            }));
            await supabaseClient.from('qa_articles').insert(qaInserts);
          }

          progress[key] = 'complete';
          await supabaseClient.from('content_clusters').update({ progress }).eq('id', clusterId);

          // Rate limiting delay
          if (articleIndex < 6) {
            await new Promise(r => setTimeout(r, 3000));
          }
        } catch (err) {
          console.error(`Error generating article ${articleIndex}:`, err);
          progress[key] = 'error';
          await supabaseClient.from('content_clusters').update({ progress }).eq('id', clusterId);
        }
      }
    }

    // Strategic internal linking across the cluster (TOFU/MOFU -> BOFU, BOFU -> supporting, TOFU -> MOFU)
    try {
      const bofu = created.find(a => a.stage === 'BOFU');
      const firstMofu = created.find(a => a.stage === 'MOFU');
      const links: any[] = [];
      if (bofu) {
        for (const a of created) {
          if (a.id === bofu.id) continue;
          links.push({ source_post_id: a.id, target_post_id: bofu.id, target_url: `/blog/${bofu.slug}`, anchor_text: bofu.title, link_type: 'cluster', funnel_direction: `${a.stage}->BOFU`, is_valid: true });
          links.push({ source_post_id: bofu.id, target_post_id: a.id, target_url: `/blog/${a.slug}`, anchor_text: a.title, link_type: 'cluster', funnel_direction: `BOFU->${a.stage}`, is_valid: true });
        }
      }
      if (firstMofu) {
        for (const a of created.filter(x => x.stage === 'TOFU')) {
          links.push({ source_post_id: a.id, target_post_id: firstMofu.id, target_url: `/blog/${firstMofu.slug}`, anchor_text: firstMofu.title, link_type: 'cluster', funnel_direction: 'TOFU->MOFU', is_valid: true });
        }
      }
      if (links.length) await supabaseClient.from('internal_links').insert(links);
    } catch (linkErr) {
      console.error('internal linking error:', linkErr);
    }

    const hasErrors = Object.values(progress).some(s => s === 'error');
    await supabaseClient.from('content_clusters').update({
      status: hasErrors ? 'error' : 'complete',
      progress,
    }).eq('id', clusterId);

    return new Response(JSON.stringify({ success: true, progress }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('generate-cluster error:', error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

// ---- Cluster planning (2026-12-06, Zel; ported from drromulusmba commit 7b0f4d6) ----
type Assignment = { question: string; angle: string };
const normTitle = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

// deno-lint-ignore no-explicit-any
async function planCluster(apiKey: string, masterPrompt: string, cluster: any, existingTitles: string[]): Promise<Assignment[]> {
  const sys = `${masterPrompt}\n\nYou are planning a content cluster for anamechimarketing.com. Never use the word "free". No dashes and no contractions.`;
  const user = `Topic: ${cluster.topic}\nAudience: ${cluster.target_audience || 'service-based business owners'}\nPrimary keyword: ${cluster.primary_keyword}\n\nPlan 6 articles. Article 1 is the PILLAR: the broad question a business owner asks about this topic. Articles 2 to 6 each answer ONE different, specific follow-up question a business owner actually asks. Rules:\n- Every question must be clearly different in intent from every other one. No two articles may be rewrites of the same question or the same keyword.\n- Do not repeat or closely rephrase any of these existing page titles: ${existingTitles.slice(0, 80).join(' | ') || 'none'}\n- Articles 2 and 3 are awareness, 4 and 5 are comparison, 6 helps a reader decide on a next step.`;
  const existing = new Set(existingTitles.map(normTitle));
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', {
        method: 'POST',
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
