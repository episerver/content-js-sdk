// This module encapsulates all the FX related functions
// These are not part of any Optimizely SDK
import {
  createBatchEventProcessor,
  createInstance,
  createOdpManager,
  createPollingProjectConfigManager,
  OptimizelyDecideOption,
} from '@optimizely/optimizely-sdk';
import { cookies } from 'next/headers';

const SDK_KEY = process.env.OPTIMIZELY_FX_SDK_KEY!;
const ACCESS_TOKEN = process.env.OPTIMIZELY_FX_ACCESS_TOKEN;
// Non-production FX tenants (e.g. the pre-production app) serve datafiles from their own
// CDN host instead of the default cdn.optimizely.com / config.optimizely.com.
const DATAFILE_URL_TEMPLATE = process.env.OPTIMIZELY_FX_DATAFILE_URL_TEMPLATE;

const pollingConfigManager = createPollingProjectConfigManager({
  sdkKey: SDK_KEY,
  datafileAccessToken: ACCESS_TOKEN,
  urlTemplate: DATAFILE_URL_TEMPLATE,
  autoUpdate: true,
  updateInterval: 60000, // 1 minute
});

const batchEventProcessor = createBatchEventProcessor();
const odpManager = createOdpManager();

const optimizelyFxClient = createInstance({
  projectConfigManager: pollingConfigManager,
  eventProcessor: batchEventProcessor,
  odpManager: odpManager,
});

/**
 * Returns the name of the ruleset in the given path. Returns `null`
 * if there is no experiment running
 */
export function getRuleset(path: string) {
  // In this example, we are mapping specific paths with experiments
  const mapping: Record<string, string> = {
    '/en/landing/': 'tv_genre',
  };

  return mapping[path] ?? null;
}

/** Gets the variation in the CMS given the variation in FX */
function getCmsVariation(fxVariation: string | null) {
  // In this example, we have chosen to use the same name for
  // FX variations and CMS variations.
  return fxVariation;
}

async function getUserContextFor(userId: string) {
  await optimizelyFxClient.onReady();

  return optimizelyFxClient.createUserContext(userId);
}

/** Returns the Optimizely user context object for the visitor identified by the cookie */
async function getUserContext() {
  const cookieStore = await cookies();
  const userId = cookieStore.get('user_id');

  if (!userId) {
    throw new Error('User ID not set in the cookie');
  }

  return getUserContextFor(userId.value);
}

/** The URL segment value standing for "no CMS variation" (the visitor is in control) */
export const CONTROL_VARIATION = 'original';

/** Prefix of the internal URL segment a routing decision is encoded into */
const DECISION_SEGMENT_PREFIX = '__v_';

/** Encodes a routing decision into the extra URL segment a cached page is stored under */
export function encodeDecision(ruleset: string, variation: string) {
  return `${DECISION_SEGMENT_PREFIX}${ruleset}--${variation}`;
}

/**
 * Reads a routing decision back out of a URL segment produced by `encodeDecision`, or
 * `null` if the segment isn't one of ours - so a visitor typing a made-up `__v_...`
 * segment can't make the page believe a decision was made that never was.
 */
export function decodeDecision(segment: string | undefined) {
  if (!segment?.startsWith(DECISION_SEGMENT_PREFIX)) {
    return null;
  }

  const [ruleset, variation] = segment.slice(DECISION_SEGMENT_PREFIX.length).split('--');

  return ruleset && variation ? { ruleset, variation } : null;
}

/**
 * Decides which arm this visitor should see for the given path, without firing an
 * impression. Called from `proxy.ts`, before the page cache is asked, so a cached page can
 * be built once per variation instead of once per visitor - see `encodeDecision` for how
 * that decision then travels to the page as part of the URL, and `confirmImpression` for
 * where the real impression is fired. Returns `null` if the path has no experiment.
 */
export async function decideForRouting(
  path: string,
  userId: string,
): Promise<{ ruleset: string; variation: string | null } | null> {
  const ruleset = getRuleset(path);

  if (!ruleset) {
    return null;
  }

  const user = await getUserContextFor(userId);
  const decision = user.decide(ruleset, [OptimizelyDecideOption.DISABLE_DECISION_EVENT]);

  return { ruleset, variation: getCmsVariation(decision.variationKey) };
}

/**
 * Fires the impression for a decision `decideForRouting` already made. Called from the
 * browser, once the decided arm has actually rendered (see `ImpressionBeacon`), because a
 * decision made before a cached page is served can't be trusted to mean "this one visitor
 * saw it" - the same cached HTML can be reused for many visitors. Re-deciding the same
 * ruleset for the same visitor is deterministic, so this always confirms the same arm
 * `decideForRouting` already picked; the only purpose of calling `decide` again here is to
 * fire the impression event, which the SDK only sends as part of a `decide` call.
 */
export async function confirmImpression(ruleset: string, userId: string): Promise<void> {
  const user = await getUserContextFor(userId);
  user.decide(ruleset); // event enabled by default: this is the impression
}

export async function trackRegistration() {
  const user = await getUserContext();
  console.log('Tracking registration for user:', user.getUserId());

  // event registration configured in Metrics in FX Ruleset
  user.trackEvent('registrations');
}
