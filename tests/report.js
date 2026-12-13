// Shared output for the tests. A passing run prints only a summary, to keep it
// short; a failure prints with its section and that section's notes.
// Add --verbose to see everything:  npm test -- --verbose
// (npm hands the flag to the last test only; the others have little to add.)
const verbose = process.argv.includes('--verbose');
let held = []; // lines of this section not printed yet
let checks = 0;
export let failures = 0;

const flush = () => { for (const line of held) console.log(line); held = []; };

export function note(line) {
  if (verbose) console.log(line);
  else held.push(line);
}

export function section(title) {
  held = [];
  note(title);
}

export function check(ok, what) {
  checks++;
  if (ok) return note(`  ok    ${what}`);
  failures++;
  flush();
  console.log(`  FAIL  ${what}`);
}

export function finish(name) {
  console.log(failures ? `\n${name}: ${failures} CHECK(S) FAILED` : `${name}: all ${checks} checks passed`);
  process.exit(failures);
}

// If a test crashes, say where it was.
process.on('uncaughtExceptionMonitor', flush);
