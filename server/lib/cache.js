// A small in-memory cache with a time limit (design 11, task T22).
//
// Used only for data every user may see and that rarely changes:
// the approved doctors list and a doctor by id. Never for health data.
//
// Each server process has its own cache. So after a change, another
// process may show old data for up to "ttlMs". That is why the time limit
// is short (60 seconds), and why the process that makes a change clears
// the cache at once.

export const makeCache = ({ ttlMs = 60 * 1000, maxEntries = 500, clock = () => Date.now() } = {}) => {
  const entries = new Map();
  // A request that is already loading a key: others wait for the same one.
  const loading = new Map();

  const get = (key) => {
    const hit = entries.get(key);
    if (!hit) return undefined;
    if (hit.expiresAt <= clock()) {
      entries.delete(key);
      return undefined;
    }
    return hit.value;
  };

  const set = (key, value) => {
    // Keep it small: drop the oldest entry when full.
    if (entries.size >= maxEntries && !entries.has(key)) entries.delete(entries.keys().next().value);
    entries.set(key, { value, expiresAt: clock() + ttlMs });
  };

  // The cached value, or load() it once and keep it.
  const remember = async (key, load) => {
    const cached = get(key);
    if (cached !== undefined) return cached;
    if (loading.has(key)) return loading.get(key);
    const promise = (async () => {
      try {
        const value = await load();
        // Not found (null) is not cached, so a new doctor shows at once.
        if (value !== null && value !== undefined) set(key, value);
        return value;
      } finally {
        loading.delete(key);
      }
    })();
    loading.set(key, promise);
    return promise;
  };

  // Clears keys that start with "prefix", or everything.
  const clear = (prefix = "") => {
    for (const key of [...entries.keys()]) if (key.startsWith(prefix)) entries.delete(key);
    loading.clear();
  };

  return { get, set, remember, clear, size: () => entries.size };
};

// The app's one cache.
const cache = makeCache();
export default cache;

// Keys, in one place.
export const DOCTOR_KEYS = {
  approvedList: "doctors:approved",
  byId: (id) => `doctors:id:${id}`,
};

// Call after any change to a doctor (profile, status, new application).
export const clearDoctorCache = () => cache.clear("doctors:");
