import { describe, expect, it } from 'vitest';
import { planUploads } from './library';
import { DriveClient, driveError, type DriveFetch } from './driveClient';

describe('Drive client', () => {
  it('tells which account is signed in', async () => {
    const ok = new DriveClient('t', async () => ({
      status: 200,
      text: '{"user":{"emailAddress":"me@example.com"}}',
    }));
    await expect(ok.email()).resolves.toBe('me@example.com');
    const silent = new DriveClient('t', async () => ({ status: 200, text: '{}' }));
    await expect(silent.email()).rejects.toThrow('which account');
  });

  it('lists the app-data folder, updates an existing file, and creates a new one there', async () => {
    const calls: { url: string; method: string; body?: string; auth?: string }[] = [];
    const request: DriveFetch = async (url, init) => {
      calls.push({ url, method: init.method, body: init.body, auth: init.headers.Authorization });
      if (url.includes('spaces=appDataFolder')) {
        return {
          status: 200,
          text: JSON.stringify({
            files: [{ id: 'abc', name: 'sunburn-settings.json', modifiedTime: '2026-11-22T00:00:00Z' }],
          }),
        };
      }
      return { status: 200, text: '{"id":"new"}' };
    };

    const client = new DriveClient('token-1', request);
    const existing = await client.listSunburnFiles();
    expect(existing).toEqual([
      { id: 'abc', name: 'sunburn-settings.json', modifiedTime: '2026-11-22T00:00:00Z' },
    ]);

    const plans = planUploads(existing, [
      { name: 'sunburn-settings.json', body: '{"kind":"sunburn-settings"}' },
      { name: 'sunburn-project-box-1.json', body: '{"kind":"sunburn-project"}' },
    ]);
    for (const plan of plans) await client.upsert(plan);

    const patch = calls.find((call) => call.method === 'PATCH');
    const post = calls.find((call) => call.method === 'POST');
    expect(patch?.url).toContain('/abc');
    expect(patch?.url).toContain('uploadType=media');
    expect(patch?.auth).toBe('Bearer token-1');
    expect(post?.body).toContain('sunburn-project-box-1.json');
    expect(post?.body).toContain('appDataFolder');
    expect(calls.every((call) => call.auth === 'Bearer token-1')).toBe(true);
  });

  it('lists every page of files', async () => {
    const urls: string[] = [];
    const client = new DriveClient('token-1', async (url) => {
      urls.push(url);
      const second = url.includes('pageToken=next%201');
      return {
        status: 200,
        text: JSON.stringify(
          second
            ? { files: [{ id: 'b', name: 'sunburn-settings.json' }] }
            : { nextPageToken: 'next 1', files: [{ id: 'a', name: 'sunburn-project-a.json' }] },
        ),
      };
    });
    const files = await client.listSunburnFiles();
    expect(files.map((f) => f.id)).toEqual(['a', 'b']);
    expect(urls).toHaveLength(2);
    expect(urls[0]).toContain('nextPageToken');
  });

  it('explains an origin refusal the way PrintCaddy does', () => {
    expect(driveError(403)).toMatch(/authorized JavaScript origin/);
    expect(driveError(500)).toBe('Google Drive returned HTTP 500.');
  });
});
