import { injectScript } from '../../scripts/injectScript';

/**
 * Extra third-party trackers for the Consent demo (all five demo sites scan /gdpr-demo).
 *
 * Each tracker either fires regardless of consent (an intended violation) or waits for its
 * OneTrust category (a Normal row). The placeholder account IDs are fake: the vendor may answer
 * with an error, but the request to its domain still happens, and that request is what the
 * scanner records.
 *
 * OneTrust's default category IDs: C0001 strictly necessary, C0002 performance, C0003 functional,
 * C0004 targeting.
 */

type Group = 'C0001' | 'C0002' | 'C0003' | 'C0004';

interface DemoTracker {
  id: string;
  /** Omit for trackers that fire without consent (intended violations). */
  requires?: Group;
  /** 0..1, for the Sporadic row. Defaults to 1. */
  chance?: number;
  load: (id: string, otIgnore: boolean) => void;
}

const GA_ID = 'G-SSDEMO0001';

const script = (src: string) => (id: string, otIgnore: boolean) =>
  injectScript({ id, src, async: true, otIgnore });

/** A request the scanner sees even when the vendor script would refuse the fake account. */
const pixel = (src: string) => () => {
  new Image(1, 1).src = src;
};

const both =
  (...steps: ((id: string, otIgnore: boolean) => void)[]) =>
  (id: string, otIgnore: boolean) =>
    steps.forEach((step, i) => step(i === 0 ? id : `${id}-${i}`, otIgnore));

const cid = () => `${Math.floor(Math.random() * 1e10)}.${Math.floor(Date.now() / 1000)}`;

export const DEMO_TRACKERS: DemoTracker[] = [
  // --- Violations: fire whatever the visitor chose ---

  // Fires without consent (Reject All).
  { id: 'demo-doubleclick', load: script('https://securepubads.g.doubleclick.net/tag/js/gpt.js') },
  // Opt-out not honored (fires after Reject All).
  { id: 'demo-adsrvr', load: script('https://js.adsrvr.org/up_loader.1.1.0.js') },
  // GPC not honored: loads even when navigator.globalPrivacyControl is true.
  {
    id: 'demo-pinterest',
    load: both(
      script('https://s.pinimg.com/ct/core.js'),
      pixel('https://ct.pinterest.com/v3/?tid=2612345678901&event=pagevisit&noscript=1')
    ),
  },
  // Sporadic with Issue: fires in about half of the Reject All runs.
  {
    id: 'demo-criteo',
    chance: 0.5,
    load: both(
      script('https://static.criteo.net/js/ld/publishertag.js'),
      pixel('https://gum.criteo.com/sync?c=46&r=1&a=1')
    ),
  },
  // Strictly necessary: Google Tag Manager runs for everyone.
  {
    id: 'demo-gtm',
    load: script(`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`),
  },

  // --- Consent-gated ---

  // Cookie misclassification: a Targeting tracker loaded under Functional consent.
  { id: 'demo-bing', requires: 'C0003', load: script('https://bat.bing.com/bat.js') },
  // Shadow (nth-party) ad tracker, Accept All / Targeting.
  {
    id: 'demo-adnxs',
    requires: 'C0004',
    load: pixel('https://ib.adnxs.com/getuid?https%3A%2F%2Fwww.shopshop.biz%2F'),
  },
  // Normal: Performance.
  {
    id: 'demo-ga',
    requires: 'C0002',
    load: () =>
      pixel(
        `https://www.google-analytics.com/g/collect?v=2&tid=${GA_ID}&cid=${cid()}&en=page_view&dl=${encodeURIComponent(location.href)}`
      )(),
  },
  { id: 'demo-hotjar', requires: 'C0002', load: script('https://static.hotjar.com/c/hotjar-3712345.js?sv=6') },
  // Normal (and Sporadic, like a real chat widget): Functional.
  {
    id: 'demo-zendesk',
    requires: 'C0003',
    chance: 0.7,
    load: script('https://static.zdassets.com/ekr/snippet.js?key=00000000-0000-0000-0000-000000000000'),
  },
];

const fired = new Set<string>();

const activeGroups = (): string =>
  String((window as unknown as { OnetrustActiveGroups?: string }).OnetrustActiveGroups ?? '');

/** Fires every tracker whose consent is met. Safe to call repeatedly: each fires at most once. */
function fireEligible(): void {
  const groups = activeGroups();
  DEMO_TRACKERS.forEach((t) => {
    if (fired.has(t.id)) return;
    if (t.requires && !groups.includes(t.requires)) return;
    fired.add(t.id);
    if (Math.random() >= (t.chance ?? 1)) return;
    try {
      t.load(t.id, !t.requires);
    } catch (err) {
      console.warn('[consent-demo] failed to load', t.id, err);
    }
  });
}

/** Fires what is allowed now, then again each time the visitor changes consent in OneTrust. */
export function startConsentDemoTrackers(): () => void {
  fireEligible();
  window.addEventListener('OneTrustGroupsUpdated', fireEligible);
  return () => window.removeEventListener('OneTrustGroupsUpdated', fireEligible);
}
