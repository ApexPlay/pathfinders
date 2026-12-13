// A short diary of a match: who connected, which messages went missing, and exactly where the
// two games disagreed. It is kept in memory and in this browser's storage, so it can still be
// read (and copied) after the match has ended or the page has been reloaded.
const KEY = 'settlers-matchlog';
const MAX_LINES = 300;

let lines = [];
try { lines = JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { lines = []; }

const stamp = () => new Date().toISOString().slice(11, 19);

export const matchLog = {
  add(text) {
    lines.push(`${stamp()} ${text}`);
    if (lines.length > MAX_LINES) lines = lines.slice(-MAX_LINES);
    try { localStorage.setItem(KEY, JSON.stringify(lines)); } catch (e) { /* no storage: memory only */ }
  },
  text() { return lines.join('\n'); },
  clear() {
    lines = [];
    try { localStorage.removeItem(KEY); } catch (e) { /* nothing to clear */ }
  },
};
