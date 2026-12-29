/** Saved drafts. Each draft has its own storage key, and `saves` lists them oldest first. */
export function createHistory(store) {
  const list = () => store.get('saves', []), key = (id) => 'save-' + id;
  return {
    list,
    /** Adds or updates a draft. Returns false when it could only be kept for this visit. */
    save(d, name) {
      const old = list().find((x) => x.id === d.id), now = new Date().toISOString();
      const entry = { id: d.id, name: name ?? old?.name ?? 'Mock draft', created: old?.created ?? now, updated: now, teams: d.config.teams, rounds: d.config.rounds, made: d.picks.length, total: d.slots.length };
      const kept = store.set(key(d.id), d);
      return store.set('saves', old ? list().map((x) => (x.id === d.id ? entry : x)) : [...list(), entry]) && kept;
    },
    open: (id) => store.get(key(id), null),
    rename: (id, name) => store.set('saves', list().map((x) => (x.id === id ? { ...x, name } : x))),
    remove(id) { store.remove(key(id)); store.set('saves', list().filter((x) => x.id !== id)); },
  };
}
