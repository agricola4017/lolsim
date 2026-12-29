import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ConfirmModal } from '../../components/ConfirmModal';

function walkSrc(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      out.push(...walkSrc(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('ConfirmModal', () => {
  it('renders nothing when dialog is null', () => {
    expect(renderToStaticMarkup(createElement(ConfirmModal, { dialog: null, onClose: () => {} }))).toBe('');
  });

  it('renders badge, title, body, detail, tone class, and custom button labels', () => {
    const html = renderToStaticMarkup(
      createElement(ConfirmModal, {
        dialog: {
          title: 'Faker wants a promise',
          badge: 'Contract Promise',
          tone: 'warning',
          body: 'Faker is asking for a playoff run.',
          detail: 'Breaking this promise costs 25% of their salary.',
          confirmLabel: 'Agree & Sign',
          cancelLabel: 'Back',
          onConfirm: () => {},
        },
        onClose: () => {},
      })
    );
    expect(html).toContain('confirm-tone-warning');
    expect(html).toContain('Contract Promise');
    expect(html).toContain('Faker wants a promise');
    expect(html).toContain('Faker is asking for a playoff run.');
    expect(html).toContain('Breaking this promise costs 25% of their salary.');
    expect(html).toContain('Agree &amp; Sign');
    expect(html).toContain('Back');
  });

  it('leaves zero native window.confirm or window.alert calls in src/', () => {
    const files = walkSrc(path.resolve(__dirname, '../..'));
    const offenders: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      if (/\bwindow\.(confirm|alert)\s*\(/.test(content)) {
        offenders.push(path.relative(process.cwd(), file));
      }
    }
    expect(offenders).toEqual([]);
  });
});
