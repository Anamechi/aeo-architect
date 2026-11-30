import { describe, it, expect } from 'vitest';
import { quoteTotals, normalizeItem, proposalHtml, QuoteRecord, isExpired } from './quotes';
const quote: QuoteRecord = { id:'test-quote-123', client_name:'Example Client', client_email:'client@example.test', client_business:'Example Business', client_revenue_range:'PRIVATE REVENUE', package_id:null, line_items:[{description:'Website refresh', amount:1500},{description:'Care',amount:97,billing:'monthly'}], subtotal:1500, discount_percent:10, discount_amount:150, total:1350, status:'draft', notes:'PRIVATE NOTES DO NOT EXPORT',expiration_date:'2027-01-15T23:59:59Z',created_at:'2026-11-30T15:00:00Z' };
describe('quote calculations and client exports', () => {
 it('separates recurring charges and discounts only the one-time investment', () => expect(quoteTotals(quote.line_items,10)).toEqual({subtotal:1500,discount_amount:150,total:1350,monthly:97}));
 it('retains existing legacy line item amounts without quantity metadata', () => expect(normalizeItem({description:'Legacy',amount:400}).amount).toBe(400));
 it('rounds each line to cents, then applies the discount', () => expect(quoteTotals([{description:'Pages',amount:0,quantity:3,unit_amount:105.555}],5)).toEqual({subtotal:316.67,discount_amount:15.83,total:300.84,monthly:0}));
 it('rejects negative, excessive and invalid discounts', () => { for(const discount of [-1,101,NaN,Infinity]) expect(()=>quoteTotals(quote.line_items,discount)).toThrow(); });
 it('rejects invalid quantities and amounts', () => { for(const quantity of [0,-1,NaN]) expect(()=>quoteTotals([{description:'Bad',amount:100,quantity}],0)).toThrow(); expect(()=>quoteTotals([{description:'Bad',amount:-1}],0)).toThrow(); });
 it('omits internal notes and client revenue from proposal', () => { const html=proposalHtml(quote); expect(html).not.toContain('PRIVATE NOTES');expect(html).not.toContain('PRIVATE REVENUE');expect(html).toContain('$97.00/month'); });
 it('escapes client names and service scope instead of executing client content', () => { const html=proposalHtml({...quote,client_name:'<script>alert(1)</script>',line_items:[{description:'<img src=x onerror=alert(1)>',amount:10,scope:'<script>bad</script>'}]});expect(html).not.toContain('<script>');expect(html).not.toContain('<img src=x');expect(html).toContain('&lt;script&gt;'); });
 it('honors the full expiry calendar day', () => {expect(isExpired(quote,new Date(2027,0,15,23,59))).toBe(false);expect(isExpired(quote,new Date(2027,0,16))).toBe(true);});
 it('embeds the approved full-color logo for offline downloads', () => { const html=proposalHtml(quote);expect(html).toContain('data:image/png;base64,');expect(html).toContain('class="letterhead"'); });
 it('uses saved business information in client documents', () => { const html=proposalHtml(quote,{business_name:'ANAMECHI Marketing, LLC',email:'approved@example.test'});expect(html).toContain('ANAMECHI Marketing, LLC');expect(html).toContain('approved@example.test');});
});
