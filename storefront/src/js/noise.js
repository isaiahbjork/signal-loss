// Tiny TV-static generator: random grey pixels on a low-res canvas, scaled up with image-rendering: pixelated.
export function makeNoise(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const { width: w, height: h } = canvas;
  const img = ctx.createImageData(w, h);
  const buf = new Uint32Array(img.data.buffer);
  return function draw(tear = 0) {
    for (let i = 0; i < buf.length; i++) {
      const v = (Math.random() * 255) | 0;
      buf[i] = 0xff000000 | (v << 16) | (v << 8) | v;
    }
    if (tear) { // a few bright horizontal tear lines
      for (let k = 0; k < 3; k++) {
        const y = (Math.random() * h) | 0;
        for (let x = 0; x < w; x++) buf[y * w + x] = 0xffe3eaed;
      }
    }
    ctx.putImageData(img, 0, 0);
  };
}

// Loop a draw fn at ~fps while `active()` is true; returns a stop function.
export function loop(fn, fps = 15) {
  let raf = 0, last = 0, running = true;
  const step = (t) => {
    if (!running) return;
    if (t - last > 1000 / fps) { last = t; fn(); }
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => { running = false; cancelAnimationFrame(raf); };
}
