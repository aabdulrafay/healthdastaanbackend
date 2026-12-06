import * as fs from 'fs';
import * as path from 'path';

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
