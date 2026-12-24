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

// A flag opts in to driving CMS content by setting these two variables (strings, since
// flag variable values always arrive as strings regardless of their declared type - a
// `cms_flag` typed as boolean but holding the literal string "false" would otherwise
// still read as truthy).
const CMS_FLAG_VARIABLE = 'cms_flag';
const CMS_PATH_VARIABLE = 'cms_path';

console.log(`fx.ts module loaded (pid=${process.pid}) at ${new Date().toISOString()}`);

/** Builds the path-to-ruleset map from every flag whose variables opt in to the CMS */
async function buildTargetUrlCache(): Promise<Map<string, string>> {
  await optimizelyFxClient.onReady();

  const featuresMap = optimizelyFxClient.getOptimizelyConfig()?.featuresMap ?? {};

  const cache = new Map<string, string>();

  for (const feature of Object.values(featuresMap)) {
    const isCmsFlag = feature.variablesMap[CMS_FLAG_VARIABLE]?.value === 'true';
    const path = feature.variablesMap[CMS_PATH_VARIABLE]?.value;

    if (isCmsFlag && path) {
      cache.set(path, feature.key);
    }
  }

  return cache;
}

// The polling config manager refreshes its datafile on this interval; re-reading the
// target URL cache on the same cadence keeps it close to current without rebuilding it on
// every single request.
const TARGET_URL_CACHE_TTL_MS = 60_000;

let targetUrlCache: { builtAt: number; map: Map<string, string> } | null = null;

/** The cached list of target URLs, rebuilt at most once per `TARGET_URL_CACHE_TTL_MS` */
async function getTargetUrlCache(): Promise<Map<string, string>> {
  if (!targetUrlCache || Date.now() - targetUrlCache.builtAt > TARGET_URL_CACHE_TTL_MS) {
    targetUrlCache = { builtAt: Date.now(), map: await buildTargetUrlCache() };
  }

  return targetUrlCache.map;
}

/**
 * Returns the key of the flag targeting the given path, from the cached list of target
 * URLs. Returns `null` if the path has no experiment.
 *
 * A flag targets a path by setting two variables: `cms_flag` (`"true"`) and `cms_path`
 * (e.g. `"/en/landing/"`). Set both on the `tv_genre` flag in FX for this sample to find
 * it - see the "Create variations in Feature Experimentation and CMS" section of the
 * README.
 */
export async function getRuleset(path: string): Promise<string | null> {
  const cache = await getTargetUrlCache();

  return cache.get(path) ?? null;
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
  const ruleset = await getRuleset(path);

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
