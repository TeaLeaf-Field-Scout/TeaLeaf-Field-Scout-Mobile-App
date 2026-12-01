import { DatabaseError } from './databaseErrors';

/**
 * Defence in depth for the public execute path. All SQL in the app is
 * authored by the app, so this is not a SQL sandbox; it stops mistakes that
 * would break the security or transaction model:
 *
 * - key and cipher commands (`PRAGMA key`, `rekey`, `cipher_*`, `kdf_iter`),
 *   which could re-key, downgrade or expose the header;
 * - ATTACH / DETACH, which can open or create a second (plaintext) file;
 * - VACUUM INTO, which writes a copy to a new file;
 * - transaction control, which the adapter owns (BEGIN, COMMIT, END,
 *   ROLLBACK, SAVEPOINT, RELEASE).
 */

const BLOCKED_FIRST_WORDS = new Set([
  'attach',
  'detach',
  'begin',
  'commit',
  'end',
  'rollback',
  'savepoint',
  'release',
]);

const BLOCKED_PRAGMAS = new Set(['key', 'rekey', 'hexkey', 'hexrekey', 'kdf_iter']);

function stripLeadingNoise(sql: string): string {
  let text = sql;
  for (;;) {
    const trimmed = text.replace(/^\s+/, '');
    if (trimmed.startsWith('--')) {
      const eol = trimmed.indexOf('\n');
      text = eol === -1 ? '' : trimmed.slice(eol + 1);
    } else if (trimmed.startsWith('/*')) {
      const end = trimmed.indexOf('*/');
      text = end === -1 ? '' : trimmed.slice(end + 2);
    } else {
      return trimmed;
    }
  }
}

export function assertStatementAllowed(statement: unknown): asserts statement is string {
  if (typeof statement !== 'string' || statement.trim().length === 0) {
    throw new DatabaseError('STATEMENT_REJECTED', 'The statement is empty.');
  }
  const text = stripLeadingNoise(statement);
  const first = /^[a-z]+/i.exec(text)?.[0].toLowerCase() ?? '';

  if (BLOCKED_FIRST_WORDS.has(first)) {
    throw new DatabaseError(
      'STATEMENT_REJECTED',
      'This statement is not allowed here (attach and transaction control are managed by the adapter).',
    );
  }
  if (first === 'vacuum' && /^vacuum\b[^;]*\binto\b/i.test(text)) {
    throw new DatabaseError('STATEMENT_REJECTED', 'VACUUM INTO is not allowed.');
  }
  if (first === 'pragma') {
    const name = /^pragma\s+(?:[a-z_][\w]*\s*\.\s*)?([a-z_][\w]*)/i.exec(text)?.[1].toLowerCase();
    if (name && (BLOCKED_PRAGMAS.has(name) || name.startsWith('cipher'))) {
      throw new DatabaseError(
        'STATEMENT_REJECTED',
        'Key and cipher PRAGMAs are not allowed on the public execute path.',
      );
    }
  }
}
