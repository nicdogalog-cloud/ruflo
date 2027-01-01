// Spots each ball while you film, with no internet and nothing uploaded.
// From the tripod behind the bowler's stumps, the bowler runs right past the
// phone just before letting go of the ball. That makes a big burst of movement
// in the picture that lasts about a second. Each one after a quiet spell = one ball.
// We mark the clip a second before the burst, so the replay starts with
// the bowler's last strides and runs through to the shot.

const W = 64, H = 36;          // tiny copy of the picture, cheap to compare
const EVERY = 100;             // look 10 times a second
const QUIET_MS = 1000;         // needs this long of calm before a new ball
const GAP_MS = 5000;           // two balls can't be closer than this
const LEAD_S = 1.0;            // start the replay this much before the burst (last strides)

export class BallSpotter {
  constructor(video, snap = null) {
    this.video = video; this.snap = snap;   // snap() = a small picture of this ball for the Balls list
    this.c = document.createElement('canvas');
    this.c.width = W; this.c.height = H;
    this.g = this.c.getContext('2d', { willReadFrequently: true });
    this.prev = null; this.timer = 0; this.marks = [];
    this.t0 = 0; this.quietSince = 0; this.lastBall = -1e9;
    this.lo = 2; this.noise = null; this.burst = null; this.spike = 0;   // movement level (0-255) that counts as "something moving"
  }

  // start() = new session. start(true) = same session going on into the next
  // part: keep the learned picture noise and the last ball's time (so GAP_MS
  // still applies), and count the time as already calm so a ball in the first
  // second of the new part is not missed.
  start(carry = false) {
    this.stop();
    this.marks = []; this.prev = null; this.t0 = performance.now();
    this.burst = null; this.spike = 0;
    if (carry) {
      this.quietSince = this.t0 - QUIET_MS;
    } else {
      this.quietSince = this.t0; this.lastBall = -1e9;
    }
    this.timer = setInterval(() => this.tick(), EVERY);
  }

  // Returns the balls: { t: seconds from the start of the clip, thumb }.
  stop() {
    clearInterval(this.timer); this.timer = 0;
    return this.marks.slice();
  }

  // Movement in the lower two thirds of the picture, where the bowler passes.
  energy() {
    const v = this.video;
    if (!v.videoWidth) return null;
    this.g.drawImage(v, 0, 0, W, H);
    const d = this.g.getImageData(0, Math.floor(H / 3), W, H - Math.floor(H / 3)).data;
    const grey = new Uint8Array(d.length / 4);
    for (let i = 0, j = 0; i < d.length; i += 4, j++) grey[j] = (d[i] * 3 + d[i + 1] * 6 + d[i + 2]) / 10;
    let e = null;
    if (this.prev) {
      let sum = 0;
      for (let k = 0; k < grey.length; k++) sum += Math.abs(grey[k] - this.prev[k]);
      e = sum / grey.length;
    }
    this.prev = grey;
    return e;
  }

  tick() {
    const e = this.energy();
    if (e == null) return;
    const now = performance.now();
    // The "calm" level follows the camera's own picture noise, so a grainy
    // phone camera in a dim net doesn't set it off.
    if (e < this.lo * 2) this.noise = this.noise == null ? e : this.noise * 0.95 + e * 0.05;
    const lo = Math.max(2, (this.noise || 0) * 2.5);
    if (this.burst) {
      // A ball = movement that lasts (bowler running in and past), not a one-off flicker.
      this.burst.n++; if (e >= lo) this.burst.hits++;
      if (this.burst.n >= 8) {
        if (this.burst.hits >= 6 && now - this.lastBall >= GAP_MS) {
          this.lastBall = now;
          let thumb = '';
          try { thumb = this.snap ? this.snap() : ''; } catch {}
          this.marks.push({ t: Math.max(0, (this.burst.t - this.t0) / 1000 - LEAD_S), thumb });
          try { this.onBall?.(); } catch {}
        }
        this.burst = null; this.quietSince = 0;
      }
      return;
    }
    if (e < lo) { this.spike = 0; if (!this.quietSince) this.quietSince = now; return; }
    // One jumpy frame on its own (a flicker, a bird) is ignored: it has to keep moving.
    if (!this.spike) { this.spike = now; return; }
    if (this.quietSince && this.spike - this.quietSince >= QUIET_MS) this.burst = { t: this.spike, n: 2, hits: 2 };
    else this.quietSince = 0;
    this.spike = 0;
  }
}
