/* AI-WRITTEN (Claude): this whole file.

   The only file that knows WHERE added routes and votes are saved. For now that
   is this browser. To share them between people, rewrite these functions to use
   an online database. Nothing else has to change: every function that a database
   would do already returns a Promise. */

const KEY = 'para-po-v1';
const DRAFT = 'para-po-draft-v1';
const memory = {}; // used when the browser blocks saving

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) || fallback;
  } catch {
    return memory[key] || fallback;
  }
}

function write(key, value) {
  memory[key] = value;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* kept in memory for this visit */
  }
}

const load = () => read(KEY, { added: [], votes: {} });

export const Store = {
  // Routes people added: { id, kind, from, to, via, note, path: [[lat, lon], ...], bothWays }
  async addedRoutes() {
    return load().added;
  },
  async addRoute(route) {
    const data = load();
    const id = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    data.added.push({ id: id, ...route });
    write(KEY, data);
    return id;
  },
  async removeRoute(id) {
    const data = load();
    data.added = data.added.filter((route) => route.id !== id);
    delete data.votes[id];
    write(KEY, data);
  },

  // Votes: { routeId: { up, down, mine: 1 | -1 | 0, reports: [{ reason, text }] } }
  async votes() {
    const result = {};
    for (const [id, vote] of Object.entries(load().votes)) {
      result[id] = {
        up: vote.value === 1 ? 1 : 0,
        down: vote.value === -1 ? 1 : 0,
        mine: vote.value,
        reports: vote.value === -1 ? [{ reason: vote.reason, text: vote.text }] : [],
      };
    }
    return result;
  },
  // value: 1 = still runs, -1 = gone or changed, 0 = take my vote back
  async vote(id, value, reason = '', text = '') {
    const data = load();
    if (value === 0) delete data.votes[id];
    else data.votes[id] = { value: value, reason: reason, text: text };
    write(KEY, data);
  },

  loadDraft: () => read(DRAFT, null),
  saveDraft: (draft) => write(DRAFT, draft),
};
