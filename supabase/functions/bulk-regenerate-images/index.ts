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
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { postIds, brandStyle = 'anamechi' } = await req.json();
    
    if (!postIds || !Array.isArray(postIds) || postIds.length === 0) {
      throw new Error('postIds array is required');
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    );

    const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY');
    if (!GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY not configured');
    }

    const results = [];

    // Process each post
    for (const postId of postIds) {
      try {
        console.log(`Processing post: ${postId}`);

        // Fetch post details
        const { data: post, error: fetchError } = await supabaseClient
          .from('blog_posts')
          .select('id, title, excerpt, category, funnel_stage')
          .eq('id', postId)
          .single();

        if (fetchError || !post) {
          console.error(`Post not found: ${postId}`);
          results.push({
            postId,
            success: false,
            error: 'Post not found'
          });
          continue;
        }

        // Create ANAMECHI brand-aligned prompt
        const brandPrompt = `Editorial photograph for a business magazine article titled "${post.title}". ${EDITORIAL_STYLE} Landscape 16:9.

Context: ${post.excerpt || post.category || 'Marketing and business systems for service-based business owners'}`;

        console.log('Generating image for:', post.title);

        // Generate the image directly on Google's Gemini API
        const generated = await geminiImage(GEMINI_API_KEY, brandPrompt);

        if (generated.status === 429) {
          results.push({
            postId,
            success: false,
            error: 'Rate limit exceeded'
          });
          continue;
        }
        if (!generated.dataUri && generated.status !== 200) {
          throw new Error(`Image generation error: ${generated.status}`);
        }

        const imageUrl = generated.dataUri;

        if (!imageUrl) {
          console.error('No image generated for post:', postId);
          results.push({
            postId,
            success: false,
            error: 'No image generated'
          });
          continue;
        }

        console.log('Image generated successfully for:', post.title);

        // Host the image so the row stores a URL, not a data URI.
        // Fall back to the data URI only if hosting fails, so a rare upload
        // error never blocks the regeneration entirely.
        let hostedUrl = imageUrl;
        try {
          const url = await hostImage(supabaseClient, imageUrl, `post-${postId}`);
          if (url) hostedUrl = url;
        } catch (hostErr) {
          console.error('Image hosting failed for', postId, hostErr);
        }

        // Update post with new image
        const { error: updateError } = await supabaseClient
          .from('blog_posts')
          .update({
            featured_image_url: hostedUrl,
            updated_at: new Date().toISOString()
          })
          .eq('id', postId);

        if (updateError) {
          console.error('Failed to update post:', updateError);
          results.push({
            postId,
            title: post.title,
            success: false,
            error: 'Failed to update post'
          });
        } else {
          results.push({
            postId,
            title: post.title,
            success: true,
            imageUrl: hostedUrl
          });
        }

      } catch (error) {
        console.error(`Error processing post ${postId}:`, error);
        results.push({
          postId,
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error'
        });
      }
    }

    const successCount = results.filter(r => r.success).length;
    const failureCount = results.filter(r => !r.success).length;

    return new Response(
      JSON.stringify({
        processed: results.length,
        successful: successCount,
        failed: failureCount,
        results
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );

  } catch (error) {
    console.error('Error in bulk-regenerate-images:', error);
    return new Response(
      JSON.stringify({ 
        error: error instanceof Error ? error.message : 'Unknown error occurred'
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
