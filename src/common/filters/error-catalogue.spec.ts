import * as fs from 'fs';
import * as path from 'path';
import catalogue = require('../../../docs/03-api/error-codes.json');

function collectTypeScriptFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTypeScriptFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('Error Catalogue Consistency (ERROR_CATALOGUE / error-codes.json)', () => {
  it('publishes matching actionable English and Urdu copy for each unique code', () => {
    const markdown = fs.readFileSync(path.resolve(__dirname, '../../../docs/03-api/ERROR_CATALOGUE.md'), 'utf8');
    const codes = catalogue.codes.map(({ code }) => code);
    expect(new Set(codes).size).toBe(codes.length);

    for (const { code, messageEn, messageUr, clientAction } of catalogue.codes) {
      expect(messageEn).toMatch(/[a-z]{2}/i);
      expect(messageUr).toMatch(/\p{Script=Arabic}/u);
      expect(clientAction.trim()).not.toBe('');
      const row = markdown.split('\n').find((line) => line.startsWith('| ' + String.fromCharCode(96) + code + String.fromCharCode(96) + ' |'));
      expect(row).toContain(messageEn);
      expect(row).toContain(messageUr);
    }

    for (const code of ['NETWORK_UNAVAILABLE', 'REQUEST_TIMEOUT', 'SERVER_UNREACHABLE']) {
      expect(catalogue.codes.find((entry) => entry.code === code)).toMatchObject({ httpStatus: 0, availability: 'client-only' });
    }
  });

  it('ensures every errorCode referenced in src/ exists in docs/03-api/error-codes.json', () => {
    const repoRoot = path.resolve(__dirname, '..', '..', '..');
    const errorCodesPath = path.join(repoRoot, 'docs', '03-api', 'error-codes.json');
    const rawCatalogue = fs.readFileSync(errorCodesPath, 'utf8');
    const parsed = JSON.parse(rawCatalogue) as { codes: Array<{ code: string }> };

    const cataloguedCodes = new Set(parsed.codes.map((entry) => entry.code));
    expect(cataloguedCodes.size).toBeGreaterThan(0);

    const srcRoot = path.join(repoRoot, 'src');
    const tsFiles = collectTypeScriptFiles(srcRoot);
    const usedCodes = new Set<string>();
    const missing: Array<{ file: string; code: string }> = [];

    const errorCodeRegex = /errorCode\s*:\s*['"]([A-Z0-9_]+)['"]/g;
    for (const filePath of tsFiles) {
      const content = fs.readFileSync(filePath, 'utf8');
      let match: RegExpExecArray | null;
      while ((match = errorCodeRegex.exec(content)) !== null) {
        const code = match[1];
        usedCodes.add(code);
        if (!cataloguedCodes.has(code)) {
          missing.push({
            file: path.relative(repoRoot, filePath),
            code,
          });
        }
      }
    }

    expect(usedCodes.size).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });
});
