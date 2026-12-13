// Who owns each cell. Players can only build inside their own land.
// The headquarters and manned guard towers claim the land around them.

export class Territory {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.owners = new Uint8Array(width * height); // 0 = nobody, else player number
    this.version = 0;
  }

  claim(cx, cy, radius, player) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy > radius * radius) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= this.width || y >= this.height) continue;
        const i = y * this.width + x;
        if (this.owners[i] === 0) this.owners[i] = player;
      }
    }
    this.version++;
  }

  clear() { this.owners.fill(0); }

  ownerAt(x, y) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return 0;
    return this.owners[y * this.width + x];
  }

  ownedCount(player) {
    let n = 0;
    for (const o of this.owners) if (o === player) n++;
    return n;
  }
}
