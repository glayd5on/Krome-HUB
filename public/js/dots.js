import { LOGOS, sampleLogo, WORDMARK_FONT } from './logos.js';

/*
 * The background: a field of soft white dots that draws the current
 * platform's logo. Changing platform makes the dots leave in the direction
 * of travel and settle into the next logo in a wave, like turning a page.
 * They shy away from the pointer, ripple where you click, and every few
 * seconds something small happens on its own — a ripple, a sheen, a comet.
 *
 * Physics runs in fixed 60 Hz steps, so it feels the same on 120 Hz screens.
 */

const STEP_MS = 1000 / 60;
const STIFFNESS = 0.055;
const DAMPING = 0.84;
const POINTER_RADIUS = 120;
const DUST_COUNT = 70;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

export function createDotField(canvas) {
  const context = canvas.getContext('2d');
  const sprite = dotSprite();
  const ids = Object.keys(LOGOS);
  const pointer = { x: 0, y: 0, active: false };
  const ripples = [];
  const comets = [];
  let particles = [];
  let dust = [];
  let shapes = {};
  let current = null;
  let width = 0;
  let height = 0;
  let pixelRatio = 1;
  let half = 0; // half the logo area's width, for wave timing
  let centerY = 0; // the logo sits in the upper part of the page, above the link field
  let radius = 1.4;
  let tick = 0;
  let dim = 0;
  let dimTarget = 0;
  let busy = false;
  let shimmer = null;
  let frame = 0;
  let lastTime = 0;
  let backlog = 0;
  let nextEventAt = performance.now() + 5000;

  function layout() {
    pixelRatio = Math.min(2, devicePixelRatio || 1);
    width = innerWidth;
    height = innerHeight;
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);

    // The logo is the hero image: big, in the upper part of the page, with the
    // title over its lower edge and the link field just below.
    const phone = width < 735;
    const areaWidth = Math.min(width * (phone ? 0.9 : 0.8), 1000);
    const areaHeight = height * (phone ? 0.34 : 0.56);
    const spacing = Math.max(7, Math.min(13, areaHeight / 34));
    centerY = height * (phone ? 0.33 : 0.4);
    half = areaWidth / 2;
    radius = spacing * 0.16;
    shapes = Object.fromEntries(ids.map((id) => [id, sampleLogo(id, areaWidth, areaHeight, spacing)]));

    const count = Math.max(...Object.values(shapes).map((points) => points.length));
    while (particles.length < count) particles.push(newParticle());
    particles.length = count;
    if (!dust.length) dust = Array.from({ length: DUST_COUNT }, newDust);

    if (current) assign(current, 0, false);
  }

  function newParticle() {
    // The first logo assembles from dots scattered all over the screen.
    return {
      x: Math.random() * width, y: Math.random() * height, vx: 0, vy: 0,
      tx: 0, ty: 0, delay: 0, alpha: 0, glow: 0, visible: true, seed: Math.random(),
    };
  }

  function newDust() {
    return {
      x: Math.random() * width, y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.12, vy: -0.05 - Math.random() * 0.15,
      size: 0.6 + Math.random() * 0.7, alpha: 0.04 + Math.random() * 0.1, seed: Math.random() * 6.28,
    };
  }

  /**
   * Gives every dot a place in the logo. Dots and places are both ordered by
   * angle around the centre and paired up, so the morph turns instead of
   * scrambling; places get one dot each and spare dots fade out.
   */
  function assign(id, direction, animate) {
    const targets = shapes[id];
    const cx = width / 2;
    const cy = centerY;
    const byAngle = (a, b) => a[0] - b[0];
    const dots = particles.map((dot, index) => [Math.atan2(dot.y - cy, dot.x - cx), index]).sort(byAngle);
    const places = targets.map(([x, y], index) => [Math.atan2(y, x), index]).sort(byAngle);

    let previousSlot = -1;
    dots.forEach(([, index], order) => {
      const slot = Math.floor((order * places.length) / dots.length);
      const [tx, ty] = targets[places[slot][1]];
      const dot = particles[index];
      dot.tx = tx;
      dot.ty = ty;
      dot.visible = slot !== previousSlot;
      previousSlot = slot;

      if (animate) {
        // Leave in the direction of travel, then land in a wave from the side we're heading to.
        const across = (tx / half + 1) / 2;
        dot.delay = tick + Math.round(Math.random() * 10 + (direction >= 0 ? 1 - across : across) * 18);
        dot.vx += (direction || (Math.random() < 0.5 ? -1 : 1)) * -(1.5 + Math.random() * 3.5);
        dot.vy += (Math.random() - 0.5) * 3;
      } else {
        dot.delay = 0;
      }
    });
  }

  function step(now) {
    tick += 1;
    dim += (dimTarget - dim) * 0.06;
    const scale = 1 + dim * 0.08;
    const baseAlpha = 0.34 - dim * 0.26;
    const cx = width / 2;
    const cy = centerY;
    const time = now / 1000;

    if (busy && tick % 55 === 0) ripples.push({ x: cx, y: cy, born: tick, strength: 0.9 });

    for (const dot of particles) {
      const tx = cx + dot.tx * scale + Math.sin(time * 0.9 + dot.seed * 6.283) * 0.45;
      const ty = cy + dot.ty * scale + Math.cos(time * 0.8 + dot.seed * 4.1) * 0.45;
      if (tick >= dot.delay) {
        dot.vx += (tx - dot.x) * STIFFNESS;
        dot.vy += (ty - dot.y) * STIFFNESS;
      }
      dot.vx *= DAMPING;
      dot.vy *= DAMPING;

      if (pointer.active) {
        const dx = dot.x - pointer.x;
        const dy = dot.y - pointer.y;
        const distanceSquared = dx * dx + dy * dy;
        if (distanceSquared < POINTER_RADIUS * POINTER_RADIUS && distanceSquared > 0.01) {
          const distance = Math.sqrt(distanceSquared);
          const force = 1 - distance / POINTER_RADIUS;
          dot.vx += (dx / distance) * force * force * 2.2;
          dot.vy += (dy / distance) * force * force * 2.2;
          dot.glow = Math.max(dot.glow, force);
        }
      }

      for (const ripple of ripples) {
        const reach = (tick - ripple.born) * 5;
        const dx = dot.x - ripple.x;
        const dy = dot.y - ripple.y;
        const distance = Math.hypot(dx, dy) || 1;
        const band = 1 - Math.abs(distance - reach) / 26;
        if (band > 0) {
          dot.vx += (dx / distance) * band * ripple.strength * 0.6;
          dot.vy += (dy / distance) * band * ripple.strength * 0.6;
          dot.glow = Math.max(dot.glow, band * 0.8);
        }
      }

      if (shimmer) {
        const along = ((dot.x - cx) + (dot.y - cy)) * 0.7071;
        const band = 1 - Math.abs(along - shimmer.position) / 42;
        if (band > 0) dot.glow = Math.max(dot.glow, band * 0.75);
      }

      dot.x += dot.vx;
      dot.y += dot.vy;
      dot.glow *= 0.93;
      const alpha = dot.visible ? baseAlpha + dot.glow * 0.55 : 0;
      dot.alpha += (alpha - dot.alpha) * 0.1;
    }

    for (let index = ripples.length - 1; index >= 0; index -= 1) {
      if ((tick - ripples[index].born) * 5 > Math.max(width, height)) ripples.splice(index, 1);
    }
    if (shimmer) {
      shimmer.position += 11;
      if (shimmer.position > half * 1.6) shimmer = null;
    }

    for (const mote of dust) {
      mote.x += mote.vx;
      mote.y += mote.vy;
      if (mote.y < -4) mote.y = height + 4;
      if (mote.x < -4) mote.x = width + 4;
      if (mote.x > width + 4) mote.x = -4;
    }

    for (let index = comets.length - 1; index >= 0; index -= 1) {
      const comet = comets[index];
      comet.trail.unshift([comet.x, comet.y]);
      comet.trail.length = Math.min(comet.trail.length, 18);
      comet.x += comet.vx;
      comet.y += comet.vy;
      if (comet.x < -200 || comet.x > width + 200 || comet.y > height + 200) comets.splice(index, 1);
    }
  }

  function draw(now) {
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, width, height);

    const time = now / 1000;
    for (const mote of dust) {
      context.globalAlpha = mote.alpha * (0.6 + 0.4 * Math.sin(time * 0.7 + mote.seed));
      context.drawImage(sprite, mote.x - mote.size, mote.y - mote.size, mote.size * 2, mote.size * 2);
    }

    for (const dot of particles) {
      if (dot.alpha < 0.01) continue;
      const size = radius * (1 + dot.glow * 0.7);
      context.globalAlpha = Math.min(1, dot.alpha);
      context.drawImage(sprite, dot.x - size, dot.y - size, size * 2, size * 2);
    }

    for (const comet of comets) {
      comet.trail.forEach(([x, y], index) => {
        const fade = 1 - index / comet.trail.length;
        const size = 1.6 * fade + 0.3;
        context.globalAlpha = 0.55 * fade * fade;
        context.drawImage(sprite, x - size, y - size, size * 2, size * 2);
      });
    }
    context.globalAlpha = 1;
  }

  function loop(now) {
    frame = 0;
    if (!lastTime) lastTime = now;
    backlog = Math.min(backlog + (now - lastTime), STEP_MS * 4);
    lastTime = now;
    while (backlog >= STEP_MS) {
      step(now);
      backlog -= STEP_MS;
    }
    surprise(now);
    draw(now);
    wake();
  }

  function wake() {
    if (frame || document.hidden) return;
    if (reducedMotion.matches) {
      settle();
      return;
    }
    frame = requestAnimationFrame(loop);
  }

  /** Reduced motion: no animation, just the logo, drawn once. */
  function settle() {
    const cx = width / 2;
    const cy = centerY;
    const scale = 1 + dimTarget * 0.08;
    for (const dot of particles) {
      dot.x = cx + dot.tx * scale;
      dot.y = cy + dot.ty * scale;
      dot.glow = 0;
      dot.alpha = dot.visible ? 0.34 - dimTarget * 0.26 : 0;
    }
    comets.length = 0;
    draw(performance.now());
  }

  /** Something small, now and then: a ripple, a sheen across the logo, or a comet. */
  function surprise(now) {
    if (now < nextEventAt || busy) return;
    nextEventAt = now + 7000 + Math.random() * 9000;
    const pick = Math.random();
    if (pick < 0.4) {
      const visible = particles.filter((dot) => dot.visible);
      const origin = visible[Math.floor(Math.random() * visible.length)];
      if (origin) ripples.push({ x: origin.x, y: origin.y, born: tick, strength: 0.55 });
    } else if (pick < 0.75) {
      shimmer = { position: -half * 1.6 };
    } else {
      const fromLeft = Math.random() < 0.5;
      const speed = 11 + Math.random() * 6;
      comets.push({
        x: fromLeft ? -40 : width + 40,
        y: Math.random() * height * 0.45,
        vx: fromLeft ? speed : -speed,
        vy: speed * (0.25 + Math.random() * 0.3),
        trail: [],
      });
    }
  }

  addEventListener('pointermove', (event) => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.active = true;
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => {
    pointer.active = false;
  });
  addEventListener('blur', () => {
    pointer.active = false;
  });
  addEventListener('resize', () => {
    layout();
    wake();
  });
  document.addEventListener('visibilitychange', () => {
    lastTime = 0;
    wake();
  });

  layout();
  // The Suno wordmark is drawn with the brand font; re-sample once it has loaded.
  document.fonts?.load(`800 40px ${WORDMARK_FONT}`).then(() => {
    layout();
    wake();
  }).catch(() => {});

  return {
    /** Draws a platform's logo; `direction` (+1 / −1) is the way the user is travelling. */
    show(id, direction = 0) {
      const animate = current !== null && !reducedMotion.matches;
      current = id;
      assign(id, direction, animate);
      wake();
    },
    /** Steps back (fainter, a little larger) while results are on screen. */
    setDim(value) {
      dimTarget = value ? 1 : 0;
      wake();
    },
    /** While a link is being analysed, ripples pulse out from the centre. */
    setBusy(value) {
      busy = value;
    },
    ripple(x, y) {
      ripples.push({ x, y, born: tick, strength: 1 });
      wake();
    },
  };
}

/** A small anti-aliased white disc, drawn once and stamped for every dot. */
function dotSprite() {
  const size = 16;
  const sprite = document.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const context = sprite.getContext('2d');
  context.fillStyle = '#fff';
  context.beginPath();
  context.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
  context.fill();
  return sprite;
}
