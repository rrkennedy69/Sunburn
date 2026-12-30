import { afterEach, describe, expect, it, vi } from 'vitest';
import { readDriveSession } from './driveSession';
import { PopupBlockedError, requestDriveGrant, requestDriveToken } from './googleAuth';

type Oauth2 = NonNullable<NonNullable<NonNullable<Window['google']>['accounts']>['oauth2']>;
type Config = Parameters<Oauth2['initTokenClient']>[0];

function fakeGoogle(answer: (config: Config) => void) {
  const request = vi.fn();
  window.google = {
    accounts: {
      oauth2: {
        initTokenClient: (config) => ({
          requestAccessToken: (options) => {
            request(options);
            answer(config);
          },
        }),
      },
    },
  };
  return request;
}

afterEach(() => {
  delete window.google;
  sessionStorage.clear();
});

describe('sync/googleAuth', () => {
  it('asks for one account without making it the session', async () => {
    const request = fakeGoogle((c) => c.callback({ access_token: 'abc', expires_in: 60 }));
    await expect(
      requestDriveGrant('id', { prompt: 'select_account', hint: 'me@example.com' }),
    ).resolves.toEqual({ token: 'abc', expiresIn: 60 });
    expect(request).toHaveBeenCalledWith({ prompt: 'select_account', login_hint: 'me@example.com' });
    expect(readDriveSession()).toBeNull();
  });

  it('remembers the token for this tab on an ordinary sign-in', async () => {
    fakeGoogle((c) => c.callback({ access_token: 'abc', expires_in: 3600 }));
    await expect(requestDriveToken('id')).resolves.toBe('abc');
    expect(readDriveSession()).toBe('abc');
  });

  it('tells a blocked window from a closed one', async () => {
    fakeGoogle((c) => c.error_callback?.({ type: 'popup_failed_to_open' }));
    await expect(requestDriveGrant('id')).rejects.toBeInstanceOf(PopupBlockedError);
    fakeGoogle((c) => c.error_callback?.({ type: 'popup_closed' }));
    await expect(requestDriveGrant('id')).rejects.not.toBeInstanceOf(PopupBlockedError);
  });
});
