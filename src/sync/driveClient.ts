import type { DriveFileRef, UploadPlan } from './library';

const DRIVE_FILES = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

export interface FetchResponse {
  status: number;
  text: string;
}

export type DriveFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string },
) => Promise<FetchResponse>;

/** Browser fetch used by the Drive dialog and the home screen. */
export const browserDriveFetch: DriveFetch = async (url, init) => {
  const response = await fetch(url, init);
  return { status: response.status, text: await response.text() };
};

export function driveError(status: number): string {
  if (status === 401 || status === 403) {
    return 'Google refused this site. Add this page’s address as an authorized JavaScript origin on the OAuth client.';
  }
  return `Google Drive returned HTTP ${status}.`;
}

export class DriveClient {
  constructor(
    private token: string,
    private request: DriveFetch,
  ) {}

  async listSunburnFiles(): Promise<DriveFileRef[]> {
    const query = encodeURIComponent("name contains 'sunburn-'");
    const files: DriveFileRef[] = [];
    let pageToken: string | undefined;
    do {
      const page = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
      const url = `${DRIVE_FILES}?spaces=appDataFolder&pageSize=100&orderBy=modifiedTime%20desc&fields=nextPageToken,files(id,name,modifiedTime)&q=${query}${page}`;
      const response = await this.request(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${this.token}` },
      });
      if (response.status < 200 || response.status >= 300) throw new Error(driveError(response.status));
      const data = JSON.parse(response.text) as {
        nextPageToken?: string;
        files?: { id?: string; name?: string; modifiedTime?: string }[];
      };
      for (const { id, name, modifiedTime } of data.files ?? []) {
        if (typeof id === 'string' && typeof name === 'string') files.push({ id, name, modifiedTime });
      }
      pageToken = data.nextPageToken;
    } while (pageToken);
    return files;
  }

  /** Address of the signed-in Google account. */
  async email(): Promise<string> {
    const response = await this.request(
      'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)',
      { method: 'GET', headers: { Authorization: `Bearer ${this.token}` } },
    );
    if (response.status < 200 || response.status >= 300) throw new Error(driveError(response.status));
    const data = JSON.parse(response.text) as { user?: { emailAddress?: string } };
    const email = data.user?.emailAddress;
    if (!email) throw new Error('Google did not say which account this is.');
    return email;
  }

  async download(id: string): Promise<string> {
    const url = `${DRIVE_FILES}/${encodeURIComponent(id)}?alt=media`;
    const response = await this.request(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${this.token}` },
    });
    if (response.status < 200 || response.status >= 300) throw new Error(driveError(response.status));
    return response.text;
  }

  async upsert(plan: UploadPlan): Promise<void> {
    if (plan.fileId) {
      const url = `${DRIVE_UPLOAD}/${encodeURIComponent(plan.fileId)}?uploadType=media`;
      const response = await this.request(url, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Content-Type': 'application/json',
        },
        body: plan.body,
      });
      if (response.status < 200 || response.status >= 300) throw new Error(driveError(response.status));
      return;
    }

    const boundary = 'sunburn';
    const meta = JSON.stringify({ name: plan.name, parents: ['appDataFolder'] });
    const payload =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
      `--${boundary}\r\nContent-Type: application/json\r\n\r\n${plan.body}\r\n` +
      `--${boundary}--`;
    const url = `${DRIVE_UPLOAD}?uploadType=multipart&fields=id`;
    const response = await this.request(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: payload,
    });
    if (response.status < 200 || response.status >= 300) throw new Error(driveError(response.status));
  }
}
