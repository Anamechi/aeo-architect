import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Plus, Eye, Pencil, Download, Printer, Trash2, FileCheck2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { QuoteRecord, QuoteItem, ProposalBusiness, QUOTE_CATALOG, REVENUE_RANGES, quoteTotals, normalizeItem, money, proposalHtml, displayDate, isExpired } from '@/lib/quotes';

type Package = { id: string; name: string; description: string | null; base_price: number | null; features: string[] };
type Draft = { client_name: string; client_email: string; client_business: string; client_revenue_range: string; package_id: string; discount_percent: number; notes: string; expiration_date: string; line_items: QuoteItem[] };
const emptyDraft = (): Draft => ({ client_name: '', client_email: '', client_business: '', client_revenue_range: 'not-disclosed', package_id: '', discount_percent: 0, notes: '', expiration_date: '', line_items: [] });
const selectClass = 'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm';

export default function Quotes() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [viewing, setViewing] = useState<QuoteRecord | null>(null);
  const [catalogChoice, setCatalogChoice] = useState('');
  const [search, setSearch] = useState('');
  const { data: quotes = [], isLoading, error: loadError } = useQuery({
    queryKey: ['custom-quotes'], queryFn: async () => {
      const { data, error } = await supabase.from('custom_quotes').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data as unknown as QuoteRecord[];
    },
  });
  const { data: packages = [], error: packagesError } = useQuery({
    queryKey: ['service-packages-for-quotes'], queryFn: async () => {
      const { data, error } = await supabase.from('service_packages').select('id,name,description,base_price,features').eq('status', 'active').order('sort_order');
      if (error) throw error;
      return data as Package[];
    },
  });
  const { data: business, isLoading: businessLoading, error: businessError } = useQuery({
    queryKey: ['proposal-business-settings'], queryFn: async () => {
      const { data, error } = await supabase.from('business_settings').select('business_name,email,phone_local').limit(1).maybeSingle();
      if (error) throw error;
      return data as ProposalBusiness | null;
    },
  });
  let totals = { subtotal: 0, discount_amount: 0, total: 0, monthly: 0 };
  try { totals = quoteTotals(draft.line_items, draft.discount_percent); } catch { /* Validation is shown when saving. */ }
  const patch = (value: Partial<Draft>) => setDraft(previous => ({ ...previous, ...value }));
  const patchItem = (index: number, value: Partial<QuoteItem>) => setDraft(previous => ({ ...previous, line_items: previous.line_items.map((item, i) => i === index ? { ...item, ...value } : item) }));
  const addItem = (description: string, amount = 0, scope = '', billing: 'one_time' | 'monthly' = 'one_time') => {
    setDraft(previous => ({ ...previous, line_items: [...previous.line_items, { description, amount, unit_amount: amount, quantity: 1, billing, scope }] }));
  };
  const save = useMutation({
    mutationFn: async () => {
      if (!draft.client_name.trim() || !draft.client_email.trim()) throw new Error('Enter the client name and email.');
      if (!draft.line_items.length) throw new Error('Add at least one service.');
      if (draft.expiration_date && draft.expiration_date < new Date().toLocaleDateString('en-CA')) throw new Error('Choose an expiration date today or later.');
      const calculated = quoteTotals(draft.line_items, draft.discount_percent);
      const payload = {
        client_name: draft.client_name.trim(), client_email: draft.client_email.trim(), client_business: draft.client_business.trim() || null,
        client_revenue_range: draft.client_revenue_range, package_id: draft.package_id || null,
        line_items: draft.line_items.map(normalizeItem), subtotal: calculated.subtotal, discount_percent: draft.discount_percent,
        discount_amount: calculated.discount_amount, total: calculated.total, notes: draft.notes.trim() || null,
        expiration_date: draft.expiration_date ? `${draft.expiration_date}T23:59:59Z` : null,
      };
      const request = editingId ? supabase.from('custom_quotes').update(payload).eq('id', editingId) : supabase.from('custom_quotes').insert({ ...payload, status: 'draft', created_by: user?.id });
      const { data, error } = await request.select().single();
      if (error) throw error;
      return data as unknown as QuoteRecord;
    },
    onSuccess: quote => {
      queryClient.invalidateQueries({ queryKey: ['custom-quotes'] });
      setOpen(false); setViewing(quote);
      toast({ title: 'Quote saved', description: 'Review the client proposal before downloading.' });
    },
    onError: (error: Error) => toast({ title: 'Quote not saved', description: error.message, variant: 'destructive' }),
  });
  const start = (quote?: QuoteRecord) => {
    setEditingId(quote?.status === 'draft' ? quote.id : null); setCatalogChoice('');
    setDraft(quote ? { client_name: quote.client_name, client_email: quote.client_email, client_business: quote.client_business || '', client_revenue_range: quote.client_revenue_range || 'not-disclosed', package_id: quote.package_id || '', discount_percent: Number(quote.discount_percent || 0), notes: quote.notes || '', expiration_date: quote.expiration_date?.slice(0, 10) || '', line_items: quote.line_items.map(normalizeItem) } : emptyDraft());
    setViewing(null); setOpen(true);
  };
  const exportProposal = (quote: QuoteRecord, print: boolean) => {
    if (businessError || businessLoading) { toast({ title: 'Business information is not ready', description: 'Wait for business information to load or check Business Settings.', variant: 'destructive' }); return; }
    const html = proposalHtml(quote, business || {});
    if (print) {
      const win = window.open('', '_blank');
      if (!win) { toast({ title: 'Allow pop-ups to print', description: 'You can also download the proposal document.' }); return; }
      win.opener = null;
      win.addEventListener('load', () => { win.focus(); win.print(); }, { once: true });
      win.document.write(html); win.document.close();
    } else {
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
      const a = document.createElement('a'); a.href = url; a.download = `ANAMECHI-Proposal-${quote.id.slice(0, 8)}.html`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  };
  const shown = quotes.filter(q => `${q.client_name} ${q.client_business || ''} ${q.client_email}`.toLowerCase().includes(search.toLowerCase()));
  return <div className="space-y-6" data-catalog-version="2026-12-05">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="admin-eyebrow">CLIENT ENGAGEMENTS</p><h1 className="text-3xl font-bold">Custom Quotes</h1><p className="text-muted-foreground mt-2">Build the scope, set the investment, and prepare a client proposal.</p></div><Button onClick={() => start()}><Plus className="mr-2 h-4 w-4"/>New Quote</Button></div>
    <div className="grid gap-4 sm:grid-cols-3">{[['Saved quotes', quotes.length], ['Drafts', quotes.filter(q => q.status === 'draft').length], ['Accepted', quotes.filter(q => q.status === 'accepted').length]].map(([label, value], index) => <Card key={label}><CardContent className={`pt-5 border-t-4 rounded-t-xl ${['border-[#00B3B0]', 'border-[#E8622A]', 'border-[#5BA858]'][index]}`}><p className="text-sm text-muted-foreground">{label}</p><p className="text-3xl font-bold mt-2">{value}</p></CardContent></Card>)}</div>
    <Input aria-label="Search quotes" placeholder="Find a client or business" value={search} onChange={e => setSearch(e.target.value)} className="max-w-md"/>
    {loadError ? <p role="alert" className="text-destructive">Quotes could not load. Refresh the page and check your connection.</p> : isLoading ? <p>Loading quotes...</p> : shown.length === 0 ? <Card><CardContent className="py-12 text-center"><FileCheck2 className="mx-auto h-9 w-9 text-[#E8622A] mb-3"/><h2 className="font-semibold">{search ? 'No matching quotes' : 'Your next proposal starts here'}</h2><p className="text-muted-foreground mt-2">{search ? 'Try another client or business name.' : 'Create a quote with selected services and a clear scope.'}</p></CardContent></Card> : <div className="grid gap-4 lg:grid-cols-2">{shown.map(quote => {
      const recurring = quoteTotals(quote.line_items, Number(quote.discount_percent || 0)).monthly;
      return <Card key={quote.id}><CardHeader><div className="flex justify-between gap-3"><div><CardTitle>{quote.client_business || quote.client_name}</CardTitle><p className="text-sm text-muted-foreground mt-1">{quote.client_name} · {quote.client_email}</p></div><Badge variant="secondary">{isExpired(quote) && !['accepted', 'declined'].includes(quote.status) ? 'expired' : quote.status}</Badge></div></CardHeader><CardContent><p className="text-xs text-muted-foreground">Created {displayDate(quote.created_at)}{quote.expiration_date ? ` · Expires ${displayDate(quote.expiration_date)}` : ''}</p><div className="flex flex-wrap items-end justify-between gap-3 border-t mt-4 pt-4"><div><p className="text-xs text-muted-foreground">One-time investment</p><p className="text-2xl font-bold">{money(Number(quote.total))}</p>{recurring > 0 && <p className="text-sm text-muted-foreground">Plus {money(recurring)}/month</p>}</div><Button variant="outline" size="sm" onClick={() => setViewing(quote)}><Eye className="mr-2 h-4 w-4"/>Review</Button></div></CardContent></Card>;
    })}</div>}
    <Dialog open={open} onOpenChange={value => { if (!save.isPending) setOpen(value); }}><DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto"><DialogHeader><DialogTitle>{editingId ? 'Edit Quote' : 'New Custom Quote'}</DialogTitle><DialogDescription>Prices stay private. Select services and confirm the amounts for this engagement.</DialogDescription></DialogHeader>
      <form onSubmit={e => { e.preventDefault(); save.mutate(); }} className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2"><div><Label htmlFor="quote-name">Client name</Label><Input id="quote-name" required value={draft.client_name} onChange={e => patch({ client_name: e.target.value })}/></div><div><Label htmlFor="quote-email">Client email</Label><Input id="quote-email" type="email" required value={draft.client_email} onChange={e => patch({ client_email: e.target.value })}/></div><div><Label htmlFor="quote-business">Business</Label><Input id="quote-business" value={draft.client_business} onChange={e => patch({ client_business: e.target.value })}/></div><div><Label htmlFor="quote-revenue">Annual revenue range</Label><select id="quote-revenue" className={selectClass} value={draft.client_revenue_range} onChange={e => patch({ client_revenue_range: e.target.value })}>{REVENUE_RANGES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><p className="text-xs text-muted-foreground mt-1">Internal context only. Set the price to match the agreed scope.</p></div></div>
        <div className="grid gap-4 sm:grid-cols-2"><div><Label htmlFor="quote-package">Service package</Label><select id="quote-package" className={selectClass} value={draft.package_id} onChange={e => patch({ package_id: e.target.value })}><option value="">Select an existing package</option>{packages.map(pkg => <option key={pkg.id} value={pkg.id}>{pkg.name}</option>)}</select>{packagesError && <p className="text-xs text-destructive">Packages could not load. You can still add custom services.</p>}<Button className="mt-2" type="button" variant="outline" disabled={!draft.package_id} onClick={() => { const pkg = packages.find(p => p.id === draft.package_id); if (pkg) addItem(pkg.name, pkg.base_price ?? 0, pkg.description || pkg.features?.join('\n') || ''); }}>Add package to quote</Button></div><div><Label htmlFor="quote-service">Custom build services</Label><select id="quote-service" className={selectClass} value={catalogChoice} onChange={e => setCatalogChoice(e.target.value)}><option value="">Select a service</option>{QUOTE_CATALOG.map((item, index) => <option key={item.name} value={String(index)}>{item.name}</option>)}</select><Button className="mt-2" type="button" variant="outline" disabled={catalogChoice === ''} onClick={() => { const service = QUOTE_CATALOG[Number(catalogChoice)]; if (service) addItem(service.name, service.price ?? 0, '', service.billing ?? (service.name === 'Managed website care' ? 'monthly' : 'one_time')); }}>Add service</Button></div></div>
        <p className="text-xs text-muted-foreground rounded-lg bg-muted p-3">The 2025 custom build worksheet is an internal reference, not an approved retail rate card. Confirm each price before saving. Existing package prices are used only when configured.</p>
        <div className="space-y-4">{draft.line_items.map((raw, index) => {
          const item = normalizeItem(raw); const reference = QUOTE_CATALOG.find(c => c.name === item.description)?.reference;
          return <fieldset key={index} className="rounded-xl border p-4 space-y-3"><legend className="px-2 text-sm font-semibold">Service {index + 1}</legend><div className="flex gap-2"><Input aria-label={`Service ${index + 1} name`} required value={item.description} onChange={e => patchItem(index, { description: e.target.value })}/><Button type="button" variant="ghost" size="icon" aria-label={`Remove service ${index + 1}`} onClick={() => patch({ line_items: draft.line_items.filter((_, i) => i !== index) })}><Trash2 className="h-4 w-4"/></Button></div><div className="grid grid-cols-2 sm:grid-cols-4 gap-3"><div><Label htmlFor={`qty-${index}`}>Quantity</Label><Input id={`qty-${index}`} type="number" min="0.01" step="0.01" required value={Number.isFinite(item.quantity) ? item.quantity : ''} onChange={e => patchItem(index, { quantity: e.target.valueAsNumber })}/></div><div><Label htmlFor={`rate-${index}`}>Unit price ($)</Label><Input id={`rate-${index}`} type="number" min="0" step="0.01" required value={Number.isFinite(item.unit_amount) ? item.unit_amount : ''} onChange={e => patchItem(index, { unit_amount: e.target.valueAsNumber })}/></div><div><Label htmlFor={`billing-${index}`}>Billing</Label><select id={`billing-${index}`} className={selectClass} value={item.billing} onChange={e => patchItem(index, { billing: e.target.value as 'one_time' | 'monthly' })}><option value="one_time">One time</option><option value="monthly">Monthly</option></select></div><div><Label>Line total</Label><p className="py-2 font-semibold">{Number.isFinite(item.amount) ? money(item.amount) : 'Enter an amount'}</p></div></div><div><Label htmlFor={`scope-${index}`}>Client-facing scope and boundaries</Label><Textarea id={`scope-${index}`} rows={3} value={item.scope} onChange={e => patchItem(index, { scope: e.target.value })} placeholder="Included deliverables, revisions, exclusions, timing and any recurring service conditions"/></div>{reference != null && <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span>Historical worksheet reference: {money(reference)}. Verify cost versus selling price.</span><Button size="sm" type="button" variant="outline" onClick={() => patchItem(index, { unit_amount: reference })}>Use reference amount</Button></div>}</fieldset>;
        })}<Button type="button" variant="outline" onClick={() => addItem('Custom service')}><Plus className="mr-2 h-4 w-4"/>Add custom line</Button></div>
        <div className="grid gap-4 sm:grid-cols-2"><div><Label htmlFor="quote-discount">One-time discount (%)</Label><Input id="quote-discount" type="number" min="0" max="100" step="0.01" required value={Number.isFinite(draft.discount_percent) ? draft.discount_percent : ''} onChange={e => patch({ discount_percent: e.target.valueAsNumber })}/><p className="text-xs text-muted-foreground mt-1">Monthly services are not discounted.</p></div><div><Label htmlFor="quote-expiry">Valid through</Label><Input id="quote-expiry" type="date" value={draft.expiration_date} onChange={e => patch({ expiration_date: e.target.value })}/></div></div>
        <div><Label htmlFor="quote-notes">Internal notes</Label><Textarea id="quote-notes" rows={3} value={draft.notes} onChange={e => patch({ notes: e.target.value })}/><p className="text-xs text-muted-foreground mt-1">Private. These notes and the revenue range never appear in the client proposal.</p></div>
        <div className="rounded-xl bg-secondary p-5 grid gap-4 sm:grid-cols-3" aria-live="polite"><div><p className="text-xs text-muted-foreground">Subtotal {money(totals.subtotal)} · Discount {money(totals.discount_amount)}</p><p className="font-semibold mt-1">One time: {money(totals.total)}</p></div><div><p className="text-xs text-muted-foreground">Separate recurring services</p><p className="font-semibold mt-1">{money(totals.monthly)}/month</p></div><div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={save.isPending}>Cancel</Button><Button type="submit" disabled={save.isPending || draft.line_items.length === 0}>{save.isPending ? 'Saving...' : 'Save and Review'}</Button></div></div>
      </form>
    </DialogContent></Dialog>
    <Dialog open={!!viewing} onOpenChange={value => { if (!value) setViewing(null); }}><DialogContent className="max-w-5xl max-h-[94vh] overflow-y-auto"><DialogHeader><DialogTitle>Review Quote and Proposal</DialogTitle><DialogDescription>Client preview below. Downloads do not send an email or change the quote status.</DialogDescription></DialogHeader>{viewing && <><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => start(viewing)}><Pencil className="mr-2 h-4 w-4"/> {viewing.status === 'draft' ? 'Edit quote' : 'Create revision'}</Button><Button variant="outline" disabled={businessLoading || !!businessError} onClick={() => exportProposal(viewing, false)}><Download className="mr-2 h-4 w-4"/>Download proposal</Button><Button disabled={businessLoading || !!businessError} onClick={() => exportProposal(viewing, true)}><Printer className="mr-2 h-4 w-4"/>Print / Save PDF</Button></div>{businessError && <p role="alert" className="text-destructive text-sm">Business details could not load. Check Business Settings before exporting.</p>}<iframe title="Client proposal preview" sandbox="" srcDoc={proposalHtml(viewing, business || {})} className="w-full h-[55vh] min-h-80 rounded-xl border bg-white"/>{viewing.notes && <div className="rounded-xl bg-muted p-4"><p className="text-sm font-semibold">Internal notes, excluded from proposal</p><p className="text-sm whitespace-pre-wrap mt-1">{viewing.notes}</p></div>}<p className="text-xs text-muted-foreground">Revenue range: {REVENUE_RANGES.find(([v]) => v === viewing.client_revenue_range)?.[1] || viewing.client_revenue_range || 'Not disclosed'}. Private admin information.</p></>}</DialogContent></Dialog>
  </div>;
}
