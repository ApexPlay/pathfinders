// Weather and the colour of the season, laid over the picture in screen space, so it costs
// the same however far you are zoomed out. Drawing only: what falls is worked out from the
// drawing clock, and the weather itself comes from the rules (seasons.js).
import { seasonOf, weatherOf } from '../sim/seasons.js';

const TINT = { spring: null, summer: [255, 235, 160, 0.05], autumn: [230, 130, 40, 0.07], winter: [200, 220, 255, 0.13] };
const DROPS = 90;
const FLAKES = 70;

export class Weather {
  constructor() {
    this.fade = { rain: 0, snow: 0, fog: 0 };
  }

  /** `time` is the drawing clock in seconds, `w` and `h` the canvas size in pixels. */
  draw(ctx, world, time, w, h, dt = 1 / 60) {
    const now = weatherOf(world);
    const step = Math.min(0.1, dt) / 2; // two seconds to come or go
    for (const k of Object.keys(this.fade)) this.fade[k] = Math.max(0, Math.min(1, this.fade[k] + (now === k ? step : -step)));
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const tint = TINT[seasonOf(world)];
    if (tint) {
      ctx.fillStyle = `rgba(${tint[0]},${tint[1]},${tint[2]},${tint[3]})`;
      ctx.fillRect(0, 0, w, h);
    }
    const unit = Math.max(1, Math.min(w, h) / 600);
    if (this.fade.rain > 0) this._rain(ctx, time, w, h, unit, this.fade.rain);
    if (this.fade.snow > 0) this._snow(ctx, time, w, h, unit, this.fade.snow);
    if (this.fade.fog > 0) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      const a = 0.32 * this.fade.fog;
      g.addColorStop(0, `rgba(215,222,228,${a})`);
      g.addColorStop(0.5, `rgba(215,222,228,${a * 0.7})`);
      g.addColorStop(1, `rgba(215,222,228,${a})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  _rain(ctx, time, w, h, unit, k) {
    ctx.fillStyle = `rgba(40,55,80,${0.12 * k})`;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = `rgba(190,210,235,${0.55 * k})`;
    ctx.lineWidth = Math.max(1, unit);
    ctx.beginPath();
    const len = 16 * unit;
    for (let i = 0; i < DROPS; i++) {
      const fall = (time * 1.6 + i * 0.6180339) % 1;
      const x = ((i * 0.7548776 + 0.13) % 1) * (w + 80 * unit) - fall * 24 * unit;
      const y = fall * (h + len) - len;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 4 * unit, y + len);
    }
    ctx.stroke();
  }

  _snow(ctx, time, w, h, unit, k) {
    ctx.fillStyle = `rgba(245,248,255,${0.8 * k})`;
    ctx.beginPath();
    for (let i = 0; i < FLAKES; i++) {
      const fall = (time * 0.12 + i * 0.6180339) % 1;
      const sway = Math.sin(time * 1.3 + i * 7.1) * 14 * unit;
      const x = ((i * 0.7548776 + 0.31) % 1) * w + sway;
      const y = fall * (h + 10) - 5;
      const r = (1.4 + (i % 3) * 0.7) * unit;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
    ctx.fill();
  }
}
