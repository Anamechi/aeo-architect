// Offline checks only. No API key, network call, database write or paid generation.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const slugs = ['generate-blog-image', 'bulk-regenerate-images', 'generate-cluster', 'generate-social-images'];
let checks = 0;
const ok = (value, label) => { assert.ok(value, label); checks++; };
function load(slug, responses = [], key = 'offline-fixture') {
  const file = path.join(root, 'supabase/functions', slug, 'index.ts');
  const source = fs.readFileSync(file, 'utf8');
  const stripped = source.replace(/^import .*?;\r?\n/gm, '');
  const compiled = ts.transpileModule(stripped, { reportDiagnostics: true, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } });
  assert.equal((compiled.diagnostics || []).filter(d => d.category === ts.DiagnosticCategory.Error).length, 0, slug + ' syntax');
  const calls = [];
  let handler;
  const context = vm.createContext({
    Response, Request, AbortSignal, TextEncoder, atob, Uint8Array, crypto: require('node:crypto').webcrypto,
    console: { log() {}, error() {} }, setTimeout: callback => callback(),
    EdgeRuntime: { waitUntil() {} }, Deno: { env: { get: name => name === 'GEMINI_API_KEY' ? key : '' } },
    serve: fn => { handler = fn; },
    createClient: () => { throw Error('Unexpected database access in offline test'); },
    fetch: async (url, options) => {
      calls.push({ url, options, body: JSON.parse(options.body) });
      if (!responses.length) throw Error('Unexpected outbound request');
      const result = responses.shift();
      return new Response(JSON.stringify(result.body), { status: result.status });
    },
  });
  vm.runInContext(compiled.outputText + '\nglobalThis.api = { geminiImage' + (slug === 'generate-cluster' ? ', planCluster' : '') + ' };', context);
  return { api: context.api, handler, calls, source };
}
const image = data => ({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/jpeg', data } }] } }] });
async function main() {
  for (const slug of slugs) {
    let t = load(slug, [{ status: 404, body: {} }, { status: 200, body: image('aGVsbG8=') }]);
    ok(!/LOVABLE_API_KEY|ai\.gateway\.lovable\.dev|<<<<<<<|>>>>>>>/.test(t.source), slug + ' no legacy gateway/conflicts');
    const result = await t.api.geminiImage('fixture', 'example');
    assert.equal(result.dataUri, 'data:image/jpeg;base64,aGVsbG8='); checks++;
    assert.equal(t.calls.length, 2); checks++;
    ok(t.calls.every(c => c.url.startsWith('https://generativelanguage.googleapis.com/') && c.options.headers['x-goog-api-key'] === 'fixture'), slug + ' direct authenticated image API');
    t = load(slug, [{ status: 401, body: {} }]);
    assert.equal((await t.api.geminiImage('fixture', 'example')).status, 401); checks++;
    assert.equal(t.calls.length, 1); checks++;
    t = load(slug, [{ status: 200, body: { candidates: [{ content: { parts: [{ inline_data: { mime_type: 'image/png', data: 'aA==' } }] } }] } }]);
    assert.equal((await t.api.geminiImage('fixture', 'example')).dataUri, 'data:image/png;base64,aA=='); checks++;
    t = load(slug, Array.from({ length: 3 }, () => ({ status: 429, body: {} })));
    assert.equal((await t.api.geminiImage('fixture', 'example')).status, 429); checks++;
    t = load(slug);
    assert.equal((await t.handler(new Request('http://offline', { method: 'OPTIONS' }))).status, 200); checks++;
    assert.equal(t.calls.length, 0); checks++;
  }
  const articles = Array.from({ length: 6 }, (_, i) => ({ question: `Question number ${i} has distinct practical meaning ${i}`, angle: `Angle ${i}` }));
  const planBody = articles => ({ choices: [{ message: { tool_calls: [{ function: { arguments: JSON.stringify({ articles }) } }] } }] });
  let t = load('generate-cluster', [{ status: 200, body: planBody(Array(6).fill(articles[0])) }, { status: 200, body: planBody(articles) }]);
  assert.equal((await t.api.planCluster('fixture', 'master policy', { topic: 'Testing', primary_keyword: 'test' }, [])).length, 6); checks++;
  assert.equal(t.calls.length, 2); checks++;
  ok(t.calls.every(c => c.url.endsWith('/v1beta/openai/chat/completions') && c.body.tool_choice.function.name === 'plan_cluster' && c.body.model === 'gemini-3.6-flash'), 'v20 planner tools and direct transport');
  t = load('generate-cluster', Array.from({ length: 3 }, () => ({ status: 200, body: planBody(articles) })));
  await assert.rejects(() => t.api.planCluster('fixture', 'master', { topic: 'Testing' }, [articles[0].question]), /Could not plan 6 distinct/); checks++;
  ok(t.source.includes("progress._error") && t.source.includes('settings.master_prompt') && t.source.includes('const EDITORIAL_STYLE'), 'v20 failure state, master prompt and editorial style retained');
  // Type-check the four complete sources with only the Deno/import boundary stubbed.
  const ambient = path.join(root, '__offline_edge_types__.d.ts');
  const remote = path.join(root, '__offline_remote__.d.ts');
  const files = slugs.map(s => path.join(root, 'supabase/functions', s, 'index.ts'));
  const options = { noEmit: true, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'], skipLibCheck: true, types: [] };
  const host = ts.createCompilerHost(options);
  const read = host.readFile.bind(host);
  host.readFile = file => file === ambient ? 'declare const Deno: { env: { get(name: string): string | undefined } };' : file === remote ? 'export declare function serve(handler: (req: Request) => Response | Promise<Response>): void; export declare function createClient(...args: any[]): any;' : read(file);
  host.fileExists = ((original) => file => file === ambient || file === remote || original(file))(host.fileExists.bind(host));
  host.resolveModuleNames = names => names.map(name => name.startsWith('https://') ? { resolvedFileName: remote, extension: ts.Extension.Dts } : undefined);
  const program = ts.createProgram([...files, ambient], options, host);
  const diagnostics = ts.getPreEmitDiagnostics(program);
  if (diagnostics.length) throw Error(ts.formatDiagnosticsWithColorAndContext(diagnostics, { getCurrentDirectory: () => root, getCanonicalFileName: p => p, getNewLine: () => '\n' }));
  checks++;
  console.log(`PASS: ${checks} offline assertions, all four functions type-check with remote boundaries stubbed. No funded API smoke test or deployment performed.`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
