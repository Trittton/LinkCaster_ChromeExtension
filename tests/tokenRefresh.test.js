import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// background.js is a service worker without exports, so it is tested the way
// the popup uses it: by sending it messages. Chrome and the network are faked.

const MINUTE = 60 * 1000;
let store;
let refreshReplies;
let send;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const newToken = () => json({ access_token: 'new-token', expires_in: 3600 });
const outage = () => new Response('Bad gateway', { status: 502 });
const refreshCalls = () => fetch.mock.calls.filter(([url]) => url.endsWith('/api/refresh-token'));

beforeEach(async () => {
  vi.useFakeTimers();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});

  store = {
    googleDriveAccessToken: 'old-token',
    googleDriveRefreshToken: 'refresh-token',
    googleDriveTokenExpiry: Date.now() - MINUTE
  };
  refreshReplies = [];

  let onMessage;
  const event = { addListener: () => {} };
  vi.stubGlobal('chrome', {
    runtime: { onInstalled: event, onMessage: { addListener: (listener) => (onMessage = listener) } },
    alarms: { onAlarm: event, create: () => {}, clear: () => {} },
    storage: {
      sync: { get: () => {}, set: () => {} },
      local: {
        get: async (keys) => Object.fromEntries(keys.map((key) => [key, store[key]])),
        set: async (values) => void Object.assign(store, values)
      }
    }
  });
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    if (url.endsWith('/api/refresh-token')) return refreshReplies.shift()();
    return json({ files: [{ id: 'folder-1', name: 'LinkCaster_Content' }] });
  }));

  vi.resetModules();
  await import('../background.js');
  send = (message) => new Promise((resolve) => onMessage(message, {}, resolve));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const prepareUpload = () => send({ action: 'prepareDriveUpload', mimeType: 'image/png' });

describe('Google Drive token refresh', () => {
  it('refreshes once when several uploads start together', async () => {
    refreshReplies = [newToken, newToken, newToken];

    const uploads = await Promise.all([prepareUpload(), prepareUpload(), prepareUpload()]);

    expect(refreshCalls()).toHaveLength(1);
    expect(uploads.map((upload) => upload.accessToken)).toEqual(['new-token', 'new-token', 'new-token']);
  });

  it('keeps using a token that is still valid', async () => {
    store.googleDriveTokenExpiry = Date.now() + 30 * MINUTE;

    expect(await prepareUpload()).toMatchObject({ success: true, accessToken: 'old-token' });
    expect(refreshCalls()).toHaveLength(0);
  });

  it('refreshes a token that is about to expire', async () => {
    store.googleDriveTokenExpiry = Date.now() + 4 * MINUTE;
    refreshReplies = [newToken];

    expect(await prepareUpload()).toMatchObject({ success: true, accessToken: 'new-token' });
    expect(store.googleDriveTokenExpiry).toBe(Date.now() + 60 * MINUTE);
  });

  it('survives two failed attempts', async () => {
    refreshReplies = [outage, outage, newToken];

    const upload = prepareUpload();
    await vi.runAllTimersAsync();

    expect(await upload).toMatchObject({ success: true, accessToken: 'new-token' });
    expect(refreshCalls()).toHaveLength(3);
  });

  it('reports a lasting outage and can recover afterwards', async () => {
    refreshReplies = [outage, outage, outage, newToken];

    const failed = prepareUpload();
    await vi.runAllTimersAsync();
    expect(await failed).toEqual({
      success: false,
      error: 'Token expired and refresh failed. Please reconnect to Google Drive.'
    });

    // The lock must be released after a failure, or every later upload would fail too.
    expect(await prepareUpload()).toMatchObject({ success: true, accessToken: 'new-token' });
  });
});
