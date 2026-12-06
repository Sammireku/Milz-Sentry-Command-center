import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const rulesContent = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

describe('Firestore Security Rules Invariants (Static & Structural Audit)', () => {
  it('enforces default-deny global safety net first', () => {
    expect(rulesContent).toContain("rules_version = '2';");
    expect(rulesContent).toMatch(/match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
  });

  it('requires verified email on identity and admin checks', () => {
    expect(rulesContent).toContain('request.auth.token.email_verified == true');
    expect(rulesContent).toContain('isVerified()');
  });

  it('covers every collection declared in firebase-blueprint.json', () => {
    const blueprint = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8'));
    const paths = Object.keys(blueprint.firestore);
    for (const colPath of paths) {
      const colName = colPath.split('/')[1];
      expect(rulesContent).toContain(`match /${colName}/{`);
    }
  });

  it('guards every document path ID and checks schema + affectedKeys on updates', () => {
    expect(rulesContent).toContain('isValidId(');
    expect(rulesContent).toContain('isValidWatchlist(incoming())');
    expect(rulesContent).toContain('affectedKeys().hasOnly(');
    expect(rulesContent).toContain('incoming().createdAt == request.time');
    expect(rulesContent).toContain('incoming().updatedAt == request.time');
  });

  it('forbids blanket isSignedIn() list queries without resource ownership', () => {
    expect(rulesContent).not.toMatch(/allow\s+(read|list)\s*:\s*if\s+isSignedIn\(\)\s*;/);
  });
});
