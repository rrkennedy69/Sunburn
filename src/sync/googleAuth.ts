/**
 * Google Identity Services token client.
 * Same approach as PrintCaddy: load https://accounts.google.com/gsi/client,
 * request an access token for the Drive app-data folder, and never handle a
 * client secret in the browser.
 */

import { rememberDriveToken } from './driveSession';

const GIS_SRC = 'https://accounts.google.com/gsi/client';
export const DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
}

interface TokenClient {
  requestAccessToken(options?: { prompt?: string; login_hint?: string }): void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient(config: {
            client_id: string;
            scope: string;
            callback: (response: TokenResponse) => void;
            error_callback?: (error?: { type?: string }) => void;
          }): TokenClient;
        };
      };
    };
  }
}

function gisReady(): boolean {
  return !!window.google?.accounts?.oauth2;
}

export function loadGoogleIdentity(): Promise<void> {
  if (gisReady()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      window.clearInterval(timer);
      if (error) reject(error);
      else resolve();
    };
    const timer = window.setInterval(() => {
      if (gisReady()) finish();
    }, 100);
    window.setTimeout(() => finish(new Error('Could not load Google sign-in.')), 8000);

    if (document.querySelector(`script[src="${GIS_SRC}"]`)) return;
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.onerror = () => finish(new Error('Could not load Google sign-in.'));
    document.head.appendChild(script);
  });
}

export interface DriveGrant {
  token: string;
  /** Lifetime in seconds. */
  expiresIn: number;
}

/** The browser stopped Google's window because it did not follow a tap. */
export class PopupBlockedError extends Error {}

export async function requestDriveToken(clientId: string, prompt: '' | 'none' = ''): Promise<string> {
  const grant = await requestDriveGrant(clientId, { prompt });
  rememberDriveToken(grant.token, grant.expiresIn);
  return grant.token;
}

/** Ask Google for a token without making it this tab's session. */
export async function requestDriveGrant(
  clientId: string,
  { prompt = '', hint }: { prompt?: '' | 'none' | 'select_account'; hint?: string } = {},
): Promise<DriveGrant> {
  await loadGoogleIdentity();
  const oauth = window.google?.accounts?.oauth2;
  if (!oauth) throw new Error('Google sign-in did not load.');

  return new Promise((resolve, reject) => {
    let client: TokenClient;
    try {
      client = oauth.initTokenClient({
        client_id: clientId,
        scope: DRIVE_APPDATA_SCOPE,
        callback: (response) => {
          if (response.access_token) {
            const expires = Number(response.expires_in);
            resolve({
              token: response.access_token,
              expiresIn: Number.isFinite(expires) && expires > 0 ? expires : 3600,
            });
            return;
          }
          if (response.error === 'origin_mismatch') {
            reject(
              new Error(
                'Google refused this site. Add this page’s address as an authorized JavaScript origin on the OAuth client.',
              ),
            );
            return;
          }
          reject(
            new Error(
              response.error
                ? `Google sign-in failed (${response.error}).`
                : 'Google sign-in did not return a token.',
            ),
          );
        },
        error_callback: (error) => {
          if (error?.type === 'popup_failed_to_open') {
            reject(new PopupBlockedError('The browser blocked the Google window. Tap again.'));
            return;
          }
          reject(new Error('Google sign-in was closed before a token was granted.'));
        },
      });
    } catch {
      reject(
        new Error(
          'Google refused to start sign-in. Add this page’s address as an authorized JavaScript origin on the OAuth client.',
        ),
      );
      return;
    }
    client.requestAccessToken({ prompt, ...(hint ? { login_hint: hint } : {}) });
  });
}
