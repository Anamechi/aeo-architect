import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// On-brand, text-free, square conceptual images (no people, so no likeness/diversity concerns).
const BRAND = 'Clean modern editorial vector illustration, ANAMECHI brand palette of deep indigo #2C21A2, teal #00B3B0, fresh green and warm orange accents on a soft off-white background, minimal, flat, professional, square 1:1 composition, high quality, absolutely no text, no words, no letters, no numbers, no logos, no watermark';

const PROMPTS = [
  `A chaotic zigzag line settling into a smooth steady upward line, symbolizing predictable revenue after chaos. ${BRAND}`,
  `A simple funnel capturing glowing dots as leads, with a gentle follow-up loop arrow, symbolizing automated lead follow up. ${BRAND}`,
  `A friendly AI chat assistant bubble beside a clock, symbolizing a 24 hour assistant that never sleeps. ${BRAND}`,
  `Four connected gears or rounded blocks working together in a ring, symbolizing four business systems in sync. ${BRAND}`,
  `Five glowing stars rising from a completed checkmark task, symbolizing growing reputation and reviews. ${BRAND}`,
  `Chat message bubbles transforming into raised hands, symbolizing fast response to interested leads. ${BRAND}`,
  `A sturdy structured foundation supporting neatly stacked growth blocks, symbolizing stability before scale. ${BRAND}`,
  `A looping arrow circulating between a storefront and a returning client, symbolizing client retention and lifetime value. ${BRAND}`,
  `A magnifying glass scanning a simple business dashboard and revealing a highlighted hidden leak, symbolizing a diagnostic scan. ${BRAND}`,
];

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
    const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY');
    if (!GEMINI_API_KEY) throw new Error('GEMINI_API_KEY not configured');

    const supa = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    );

    // Ensure a public bucket exists (ignore error if it already exists)
    try { await supa.storage.createBucket('social-images', { public: true }); } catch (_e) { /* exists */ }

    const results: { index: number; url: string | null; error?: string }[] = [];

    for (let i = 0; i < PROMPTS.length; i++) {
      try {
        const generated = await geminiImage(GEMINI_API_KEY, PROMPTS[i]);
        if (!generated.dataUri && generated.status !== 200) {
          results.push({ index: i, url: null, error: `image api ${generated.status}` });
          continue;
        }
        const dataUri: string | undefined = generated.dataUri ?? undefined;
        if (!dataUri || !dataUri.includes(',')) {
          results.push({ index: i, url: null, error: 'no image' });
          continue;
        }
        const b64 = dataUri.split(',')[1];
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);

        const path = `aug23-31/post-${i + 1}.png`;
        const { error: upErr } = await supa.storage
          .from('social-images')
          .upload(path, bytes, { contentType: 'image/png', upsert: true });
        if (upErr) {
          results.push({ index: i, url: null, error: `upload ${upErr.message}` });
          continue;
        }
        const { data: pub } = supa.storage.from('social-images').getPublicUrl(path);
        results.push({ index: i, url: pub.publicUrl });
      } catch (e) {
        results.push({ index: i, url: null, error: e instanceof Error ? e.message : 'unknown' });
      }
    }

    return new Response(JSON.stringify({ results }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('generate-social-images error:', error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
