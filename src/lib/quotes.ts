import { proposalLogo } from './proposal-brand';
export type Billing = 'one_time' | 'monthly';
export interface QuoteItem {
  description: string;
  amount: number;
  quantity?: number;
  unit_amount?: number;
  billing?: Billing;
  scope?: string;
}
export interface QuoteRecord {
  id: string;
  client_name: string;
  client_email: string;
  client_business: string | null;
  client_revenue_range: string | null;
  package_id: string | null;
  line_items: QuoteItem[];
  subtotal: number;
  discount_percent: number;
  discount_amount: number;
  total: number;
  status: string;
  notes: string | null;
  expiration_date: string | null;
  created_at: string;
}
export interface ProposalBusiness {
  business_name?: string;
  email?: string;
  phone_local?: string;
  logo_url?: string;
}
export const money = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
const cents = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
export function normalizeItem(item: QuoteItem): Required<QuoteItem> {
  const quantity = item.quantity ?? 1;
  const unit_amount = item.unit_amount ?? item.amount / quantity;
  return { description: item.description, quantity, unit_amount, amount: cents(quantity * unit_amount), billing: item.billing ?? 'one_time', scope: item.scope ?? '' };
}
export function quoteTotals(items: QuoteItem[], discount: number) {
  if (!Number.isFinite(discount) || discount < 0 || discount > 100) throw new Error('Discount must be between 0 and 100.');
  const normalized = items.map(normalizeItem);
  for (const item of normalized) {
    if (!item.description.trim()) throw new Error('Each service needs a name.');
    if (!Number.isFinite(item.quantity) || item.quantity <= 0 || !Number.isFinite(item.unit_amount) || item.unit_amount < 0) throw new Error('Enter a positive quantity and a nonnegative price for every service.');
    if (!Number.isFinite(item.amount)) throw new Error('The service amount is too large.');
  }
  const subtotal = cents(normalized.filter(i => i.billing === 'one_time').reduce((sum, i) => sum + i.amount, 0));
  const monthly = cents(normalized.filter(i => i.billing === 'monthly').reduce((sum, i) => sum + i.amount, 0));
  const discount_amount = cents(subtotal * discount / 100);
  return { subtotal, discount_amount, total: cents(subtotal - discount_amount), monthly };
}
// Historical worksheet reference values are not approved retail rates.
// They are shown privately and applied only through an explicit admin action.
export const QUOTE_CATALOG: { name: string; reference: number | null; price?: number; billing?: 'monthly' | 'one_time' }[] = [
  { name: 'Sales and booking module', reference: 3850 },
  { name: 'Database reactivation module', reference: 3850 },
  { name: 'Contracts module', reference: 5250 },
  { name: 'Automation build', reference: 1000 },
  { name: 'Logo design', reference: 280 },
  { name: 'Website build, up to 3 pages', reference: 1800 },
  { name: 'Additional website page', reference: 105 },
  { name: 'Funnel build, up to 3 pages', reference: 900 },
  { name: 'Form build', reference: 140 },
  { name: 'Survey build', reference: 280 },
  { name: 'Workflow build', reference: 280 },
  { name: 'Calendar build', reference: 280 },
  { name: 'Basic conversational AI', reference: 1750 },
  { name: 'Voice AI creation', reference: 1750 },
  { name: 'AI SEO and answer engine optimization', reference: 5940 },
  { name: 'TOFU, MOFU and BOFU content', reference: 1400 },
  { name: 'Membership or course, up to 15 lessons', reference: 3500 },
  { name: 'Contract and document build', reference: 420 },
  { name: 'Affiliate campaign build', reference: 1750 },
  { name: 'Ads Manager setup', reference: 600 },
  { name: 'Custom AI assistant prompt', reference: 2100 },
  { name: 'Account setup after build', reference: 700 },
  { name: 'OAuth setup', reference: 350 },
  { name: 'Custom API connection', reference: 1750 },
  { name: 'Additional connection point', reference: 210 },
  { name: 'Custom website refresh', reference: null },
  { name: 'Custom-coded website replacement', reference: null },
  { name: 'Managed website care', reference: null },
  { name: 'SEO management (monthly)', reference: 297, price: 297, billing: 'monthly' },
  { name: 'SEO setup (one-time)', reference: 750, price: 750, billing: 'one_time' },
  { name: 'AEO setup (one-time, starting at)', reference: 2500, price: 2500, billing: 'one_time' },
  { name: 'AEO management (monthly)', reference: 997, price: 997, billing: 'monthly' },
  { name: 'Custom service', reference: null },
];
export const REVENUE_RANGES = [
  ['not-disclosed', 'Not disclosed'], ['0-50k', 'Under $50,000'], ['50k-100k', '$50,000 to $100,000'],
  ['100k-250k', '$100,000 to $250,000'], ['250k-500k', '$250,000 to $500,000'],
  ['500k-1m', '$500,000 to $1 million'], ['1m+', '$1 million or more'], ['250k+', '$250,000 or more (legacy)'],
] as const;
export function escapeHtml(text: unknown) {
  return String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}
export function displayDate(value: string) {
  return new Date(value.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}
export function isExpired(quote: Pick<QuoteRecord, 'expiration_date'>, today = new Date()) {
  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  return !!quote.expiration_date && quote.expiration_date.slice(0, 10) < date;
}
// Explicit client-field allowlist. Internal notes, revenue, reference costs and margins never enter the export.
export function proposalHtml(quote: QuoteRecord, business: ProposalBusiness = {}) {
  const name = business.business_name || 'ANAMECHI Marketing';
  const items = quote.line_items.map(normalizeItem);
  const monthly = quoteTotals(items, quote.discount_percent).monthly;
  const rows = items.map(item => `<tr><td><strong>${escapeHtml(item.description)}</strong>${item.scope ? `<p>${escapeHtml(item.scope).replace(/\n/g, '<br>')}</p>` : ''}</td><td>${item.quantity}</td><td>${money(item.unit_amount)}</td><td>${money(item.amount)}${item.billing === 'monthly' ? '/month' : ''}</td></tr>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Proposal ${escapeHtml(quote.id.slice(0, 8))}</title><style>
  *{box-sizing:border-box}body{font:15px/1.6 Arial,sans-serif;color:#211955;background:#fff;margin:0}main{max-width:900px;margin:auto;padding:48px}header{border-top:7px solid #E8622A;padding-top:22px;display:flex;justify-content:space-between;gap:24px}h1{font-size:32px;color:#2C21A2;margin:14px 0}h2{font-size:18px}small,.muted{color:#626277}.letterhead{text-align:center;margin-bottom:24px}.letterhead img{width:145px;height:auto;object-fit:contain}.brand{font-size:20px;font-weight:bold}.bar{height:4px;background:linear-gradient(90deg,#2C21A2 25%,#00B3B0 25%,#00B3B0 50%,#5BA858 50%,#5BA858 75%,#E8622A 75%);margin:28px 0}table{width:100%;border-collapse:collapse;margin:24px 0}th{text-align:left;background:#f2f0fa}th,td{padding:14px 10px;border-bottom:1px solid #ddd;vertical-align:top}td p{white-space:normal;margin:6px 0;font-size:13px}td:not(:first-child){white-space:nowrap}dl{margin-left:auto;max-width:360px}dl div{display:flex;justify-content:space-between;gap:20px;margin:8px 0}dd{margin:0}.total{font-size:20px;font-weight:bold;border-top:2px solid #00B3B0;padding-top:12px}.notice{background:#fff4ee;padding:16px;border-left:4px solid #E8622A}footer{border-top:1px solid #ddd;margin-top:40px;padding-top:16px;font-size:12px;color:#626277}@media(max-width:600px){main{padding:20px}header{display:block}th,td{padding:8px 4px;font-size:12px}}@media print{main{padding:12mm}thead{display:table-header-group}tr{break-inside:avoid}body{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
  </style></head><body><main><div class="letterhead"><img src="${proposalLogo}" alt="ANAMECHI Marketing full-color lightbulb logo"></div><header><div><div class="brand">${escapeHtml(name)}</div><div>${escapeHtml(business.email || '')}</div><div>${escapeHtml(business.phone_local || '')}</div></div><div><strong>Proposal ${escapeHtml(quote.id.slice(0, 8).toUpperCase())}</strong><br>Prepared ${displayDate(quote.created_at)}${quote.expiration_date ? `<br>Valid through ${displayDate(quote.expiration_date)}` : ''}</div></header><h1>Project scope and investment</h1><p class="notice">Draft quote preview. Complete the proposal narrative and approved agreement terms before client delivery.</p><div>Prepared for <strong>${escapeHtml(quote.client_name)}</strong>${quote.client_business ? `, ${escapeHtml(quote.client_business)}` : ''}<br>${escapeHtml(quote.client_email)}</div><div class="bar"></div>${isExpired(quote) ? '<p class="notice">This proposal has expired. Please request an updated proposal before proceeding.</p>' : ''}<h2>Included services</h2><table><thead><tr><th>Service and scope</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table><dl><div><dt>One-time subtotal</dt><dd>${money(quote.subtotal)}</dd></div>${quote.discount_amount ? `<div><dt>One-time discount (${quote.discount_percent}%)</dt><dd>${money(quote.discount_amount)}</dd></div>` : ''}<div class="total"><dt>One-time investment</dt><dd>${money(quote.total)}</dd></div>${monthly ? `<div class="total"><dt>Monthly services</dt><dd>${money(monthly)}/month</dd></div>` : ''}</dl><h2>Next step</h2><p>Reply to confirm the proposed scope or request changes. Work begins after the scope, schedule and payment arrangements are agreed in writing.</p><footer>Only the services and scope listed above are included. Additional work requires a separate agreement. Recurring services, where listed, are separate from the one-time investment. This proposal is not an invoice or payment receipt.</footer></main></body></html>`;
}
