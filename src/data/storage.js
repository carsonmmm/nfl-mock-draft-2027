const PREFIX = 'mockdraft:';

/** Browser storage that quietly falls back to memory when it is blocked or full. */
export function createStore(getBackend = () => globalThis.localStorage) {
  const memory = new Map();
  let backend = null, working = false;
  try {
    backend = getBackend();
    backend.setItem(PREFIX + 'test', '1');
    backend.removeItem(PREFIX + 'test');
    working = true;
  } catch { backend = null; }
  return {
    persistent: () => working,
    get(key, fallback) {
      if (memory.has(key)) return memory.get(key);
      try {
        const raw = backend?.getItem(PREFIX + key);
        return raw == null ? fallback : JSON.parse(raw);
      } catch { return fallback; }
    },
    /** Returns false when the value could only be kept for this visit. */
    set(key, value) {
      memory.set(key, value);
      try {
        if (!backend) return false;
        backend.setItem(PREFIX + key, JSON.stringify(value));
        return (working = true);
      } catch { return (working = false); }
    },
    remove(key) {
      memory.delete(key);
      try { backend?.removeItem(PREFIX + key); } catch { /* nothing saved to remove */ }
    },
  };
}
