// Labelled form controls using Sable's .field classes. Errors are text, linked with aria-describedby.
import type { ComponentChildren, Ref } from 'preact';

export interface TextFieldProps {
  id: string;
  label: string;
  value: string;
  onInput: (value: string) => void;
  type?: 'text' | 'email' | 'password' | 'tel' | 'url' | 'date' | 'time';
  autoComplete?: string;
  inputMode?: 'text' | 'email' | 'tel' | 'url';
  error?: string;
  hint?: string;
  list?: string;
  inputRef?: Ref<HTMLInputElement>;
  mailish?: boolean;
  after?: ComponentChildren;
}

export function TextField(p: TextFieldProps) {
  const hintId = p.hint ? `${p.id}-hint` : undefined;
  const errId = p.error ? `${p.id}-err` : undefined;
  const describedBy = [hintId, errId].filter(Boolean).join(' ') || undefined;
  return (
    <div class={`field${p.error ? ' field--invalid' : ''}`}>
      <label class="field__label" for={p.id}>
        {p.label}
      </label>
      {p.hint && (
        <p class="field__help" id={hintId}>
          {p.hint}
        </p>
      )}
      <input
        class="input"
        id={p.id}
        value={p.value}
        ref={p.inputRef}
        {...({ type: p.type ?? 'text', list: p.list } as Record<string, unknown>)}
        autoComplete={p.autoComplete}
        inputMode={p.inputMode}
        autoCapitalize={p.mailish ? 'none' : undefined}
        spellcheck={p.mailish ? false : undefined}
        aria-invalid={p.error ? 'true' : undefined}
        aria-describedby={describedBy}
        onInput={(e) => p.onInput((e.currentTarget as HTMLInputElement).value)}
      />
      {p.after}
      {p.error && (
        <p class="field__error" id={errId}>
          {p.error}
        </p>
      )}
    </div>
  );
}
