// Tiny external store so the toast and the hint (separate Preact roots/routes) share state.
import { useEffect, useState } from 'preact/hooks';

export function createStore<T>(initial: T) {
  let value = initial;
  const subs = new Set<() => void>();
  return {
    get: () => value,
    set(v: T) {
      value = v;
      subs.forEach((f) => f());
    },
    use(): T {
      const [v, setV] = useState(value);
      useEffect(() => {
        const f = () => setV(value);
        subs.add(f);
        f();
        return () => void subs.delete(f);
      }, []);
      return v;
    },
  };
}
