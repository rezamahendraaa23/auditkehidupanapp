import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { bundledFingerprints, compareVersions } from '../scriptUpdate';
import { APP_VERSION } from '../../version';

const codeGs = readFileSync(resolve(__dirname, '../../../apps-script/Code.gs'), 'utf8');

describe('Apps Script automatic update', () => {
  it('ships Code.gs at the same version as the app', () => {
    // The app asks the script for this version; the release tag must hold the same Code.gs
    expect(codeGs).toContain(`const REKA_CODE_VERSION = '${APP_VERSION}';`);
  });

  it('orders versions, pre-releases before the release', () => {
    expect(compareVersions('2.4.1', '2.4.0')).toBe(1);
    expect(compareVersions('2.4.0', '2.4.1')).toBe(-1);
    expect(compareVersions('2.10.0', '2.9.9')).toBe(1);
    expect(compareVersions('2.4.1', '2.4.1')).toBe(0);
    expect(compareVersions('2.4.1', '2.4.1-uji.2')).toBe(1);
    expect(compareVersions('2.4.1-uji.10', '2.4.1-uji.2')).toBe(1);
  });

  it('fingerprints the files without \\r, as the script does', async () => {
    const { codeSha256 } = await bundledFingerprints();
    const expected = createHash('sha256').update(codeGs.replace(/\r\n/g, '\n'), 'utf8').digest('hex');
    expect(codeSha256).toBe(expected);
  });

  it('keeps the script scopes to this one sheet and outside requests', () => {
    const manifest = JSON.parse(
      readFileSync(resolve(__dirname, '../../../apps-script/appsscript.json'), 'utf8')
    ) as { oauthScopes: string[] };
    expect(manifest.oauthScopes).toEqual([
      'https://www.googleapis.com/auth/spreadsheets.currentonly',
      'https://www.googleapis.com/auth/script.external_request',
    ]);
  });
});
