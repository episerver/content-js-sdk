// This module encapsulates all the FX related functions
// These are not part of any Optimizely SDK
import {
  createBatchEventProcessor,
  createInstance,
  createOdpManager,
  createPollingProjectConfigManager,
  eventDispatcher as defaultEventDispatcher,
} from '@optimizely/optimizely-sdk';
import { cookies, headers } from 'next/headers';

const SDK_KEY = process.env.OPTIMIZELY_FX_SDK_KEY!;
const ACCESS_TOKEN = process.env.OPTIMIZELY_FX_ACCESS_TOKEN;

const pollingConfigManager = createPollingProjectConfigManager({
  sdkKey: SDK_KEY,
  datafileAccessToken: ACCESS_TOKEN,
  // Optional: point the SDK at a non-production datafile CDN, e.g.
  // https://dev.cdn.optimizely.com/datafiles/%s.json
  urlTemplate: process.env.OPTIMIZELY_FX_DATAFILE_URL_TEMPLATE,
  autoUpdate: true,
  updateInterval: 60000, // 1 minute
});

// Optional: send events to a non-production endpoint, e.g.
// https://dev.logx.optimizely.com/v1/events
const EVENTS_URL = process.env.OPTIMIZELY_FX_EVENTS_URL;

const batchEventProcessor = createBatchEventProcessor({
  eventDispatcher:
    EVENTS_URL ?
      {
        dispatchEvent: event =>
          defaultEventDispatcher.dispatchEvent({ ...event, url: EVENTS_URL }),
      }
    : undefined,
});
const odpManager = createOdpManager();

const optimizelyFxClient = createInstance({
  projectConfigManager: pollingConfigManager,
  eventProcessor: batchEventProcessor,
  odpManager: odpManager,
});

/**
 * Returns the names of the flags to evaluate for the given path, in
 * priority order. Returns an empty list if there is no experiment running
 */
function getRulesets(path: string) {
  // In this example, we are mapping specific paths with flags. The first
  // flag that is enabled for the user decides the variation.
  const mapping: Record<string, string[]> = {
    '/en/home/': ['browser_ui', 'hero_message'],
  };

  return mapping[path] ?? [];
}

/** Returns the browser name from a User-Agent header */
function getBrowser(userAgent: string) {
  // Order matters: Edge and Opera user agents also contain "Chrome"
  if (/Edg(e|A|iOS)?\//.test(userAgent)) return 'edge';
  if (/OPR\//.test(userAgent)) return 'opera';
  if (/Firefox\/|FxiOS\//.test(userAgent)) return 'firefox';
  if (/Chrome\/|CriOS\//.test(userAgent)) return 'chrome';
  if (/Safari\//.test(userAgent)) return 'safari';
  return 'other';
}

/** Returns the Optimizely user context object from cookies and headers */
async function getUserContext() {
  await optimizelyFxClient.onReady();

  const cookieStore = await cookies();
  const userId = cookieStore.get('user_id');

  if (!userId) {
    throw new Error('User ID not set in the cookie');
  }

  const headerStore = await headers();
  const browser = getBrowser(headerStore.get('user-agent') ?? '');

  // Attributes are used by FX audiences, e.g. "browser equals chrome"
  return optimizelyFxClient.createUserContext(userId.value, { browser });
}

/** Gets the variation in the CMS given the variation in FX */
function getCmsVariation(fxVariation: string | null) {
  // In this example, we have chosen to use the same name for
  // FX variations and CMS variations.
  return fxVariation;
}

/** Gets the variation in the given path for the current visiting user */
export async function getVariation(path: string) {
  const rulesets = getRulesets(path);

  if (rulesets.length === 0) {
    return null;
  }

  const user = await getUserContext();

  for (const ruleset of rulesets) {
    const decision = user.decide(ruleset);

    if (decision.enabled) {
      return getCmsVariation(decision.variationKey);
    }
  }

  return null;
}

export async function trackRegistration() {
  const user = await getUserContext();

  user.trackEvent('registrations');
}
