// base to a whole-number power by repeated multiplication. Plain multiplication gives the same
// answer in every browser; `**` is allowed to differ in the last digit between engines, and two
// players whose games differ by that much drift apart.
export function powInt(base, n) {
  let out = 1;
  for (let i = 0; i < n; i++) out *= base;
  return out;
}
