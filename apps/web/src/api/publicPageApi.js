// A business's website's own client (ROADMAP Stage 2 item 29, Q6): the page, its form and its pictures, read with the
// browser's own fetch and the shared contracts, without the console's client. On the websites' own address (`kwazo.fyi`)
// everything it asks for is on that same address, so a visitor loads nothing from getkwazo.com; inside the console (its
// `/gyms/{slug}` and Your website's preview) it asks the api's own address. No cookie is sent: the website signs nobody in.
import {
  WEBSITE_PAGE_DATA_ID,
  gymEnquiryResponseSchema,
  publicGymPageResponseSchema,
  sendCodeResponseSchema,
  websiteJoinPaymentResponseSchema,
  websiteJoinQuoteResponseSchema,
  websiteReportResponseSchema,
  writtenWebsitePageSchema,
} from '@app/shared';

const API = import.meta.env.VITE_API_URL ?? '';

/** A reply that did not match its contract: the server answered with something the page cannot read. */
function contractError(what) {
  const err = new Error(`response for ${what} did not match its contract`);
  err.isContractError = true;
  return err;
}

/** A reply that went wrong, shaped as the console's client shapes one, so `apiErrors.js` reads both the same way. */
function replyError(status, data) {
  const err = new Error(`request failed with ${status}`);
  err.response = { status, data };
  return err;
}

/** The page's data the server wrote into this page before sending it (Q14-a): `{ page, drawn }`, its `page` null for a website
 *  nobody sees. Null when there is none, or none this page can read, or it is another business's: the website then asks for
 *  it, as it always did (the server that writes it was away, or older than the page). `drawn`: how the server drew the page
 *  too, null where it did not. */
export function writtenPage(slug, doc = document) {
  const block = doc.getElementById(WEBSITE_PAGE_DATA_ID);
  if (block === null) return null;
  let data;
  try {
    data = JSON.parse(block.textContent);
  } catch {
    return null;
  }
  const parsed = writtenWebsitePageSchema.safeParse(data);
  return parsed.success && parsed.data.slug === slug ? { page: parsed.data.page, drawn: parsed.data.drawn ?? null } : null;
}

/** `base`: where the api is, '' for the page's own address. */
export function websiteApi(base = API) {
  const at = (path) => `${base}${path}`;
  const page = (slug) => `/v1/public/gyms/${encodeURIComponent(slug)}`;

  async function call(path, init = {}) {
    // Offline the error has no `response`, which is how it is told apart from a refusal.
    const res = await fetch(at(path), { ...init, credentials: 'omit' });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw replyError(res.status, data);
    return data;
  }

  const post = (body) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  async function read(schema, what, request) {
    const parsed = schema.safeParse(await request);
    if (!parsed.success) throw contractError(what);
    return { data: parsed.data };
  }

  return {
    /** The page as visitors see it; `{ data: { page } }`. */
    getPage: (slug) => read(publicGymPageResponseSchema, 'this page', call(page(slug))),
    /** The page's form; `{ data: { received } }`. */
    sendEnquiry: (slug, body) =>
      read(gymEnquiryResponseSchema, 'your message', call(`${page(slug)}/enquiries`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })),
    /** Report this page (Q6): the reason and the words; the page is the one in the address. */
    report: (slug, body) =>
      read(websiteReportResponseSchema, 'your report', call(`${page(slug)}/reports`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })),
    /** Pay online when joining (Q7): the line as this visitor pays for it, the code to their email, Pay, and how it went. */
    joinQuote: (slug, body) => read(websiteJoinQuoteResponseSchema, 'this membership', call(`${page(slug)}/join/quote`, post(body))),
    joinCode: (slug, body) => read(sendCodeResponseSchema, 'your code', call(`${page(slug)}/join/code`, post(body))),
    joinPay: (slug, body) => read(websiteJoinPaymentResponseSchema, 'your payment', call(`${page(slug)}/join/payments`, post(body))),
    joinStatus: (slug, id) => read(websiteJoinPaymentResponseSchema, 'your payment', call(`${page(slug)}/join/payments/${encodeURIComponent(id)}`)),
    /** A visit (Q5), with the word the address came with: sent once the page is on the screen, never waited for, and its answer
     *  never read (it is the same for every page). */
    visit: (slug, from) => {
      fetch(at(`${page(slug)}/visits`), { ...post(from === null ? {} : { from }), credentials: 'omit', keepalive: true }).catch(() => {});
    },
    /** A photo's address; `small` its small copy (the photo where it has none). */
    photoUrl: (slug, photoId, small = false) => at(`${page(slug)}/photos/${encodeURIComponent(photoId)}${small ? '/small' : ''}`),
    logoUrl: (slug, logoId, small = false) => at(`${page(slug)}/logo/${encodeURIComponent(logoId)}${small ? '/small' : ''}`),
  };
}
