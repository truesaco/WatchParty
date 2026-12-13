import type { ComponentChildren } from 'preact';
import { t } from '../lib/i18n';

/** Empty, error and offline boxes (Sable: .state--empty|--error|--offline). */
export function StateBox({
  kind,
  title,
  body,
  children,
}: {
  kind: 'empty' | 'error' | 'offline';
  title?: string;
  body?: string;
  children?: ComponentChildren;
}) {
  return (
    <div class={`state state--${kind}`} role={kind === 'error' ? 'alert' : undefined}>
      {title && <p class="state__title">{title}</p>}
      {body && <p>{body}</p>}
      {children}
    </div>
  );
}

export function RetryButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" class="btn btn--primary" onClick={onClick}>
      {t('auth.btn.tryAgain')}
    </button>
  );
}

/** A visually hidden status plus `count` skeleton cards. */
export function SkeletonList({ count, label = t('common.loading') }: { count: number; label?: string }) {
  return (
    <div class="stack" aria-busy="true">
      <p role="status" class="muted">
        {label}
      </p>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} class="skeleton skeleton--card" aria-hidden="true" />
      ))}
    </div>
  );
}
