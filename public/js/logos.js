/*
 * The platforms' marks, drawn as plain filled shapes on a 100×100 canvas so
 * the dot field can sample them. Simplified on purpose: at dot resolution
 * they still read as the brand.
 */

export const WORDMARK_FONT = "'Outfit', 'SF Pro Display', -apple-system, sans-serif";

export const LOGOS = {
  suno(context) {
    // Suno is known by its wordmark.
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.font = `800 40px ${WORDMARK_FONT}`;
    const size = (40 * 94) / context.measureText('suno').width;
    context.font = `800 ${size}px ${WORDMARK_FONT}`;
    context.fillText('suno', 50, 50);
  },

  youtube(context) {
    roundedRect(context, 4, 19, 92, 62, 17);
    context.fill();
    context.globalCompositeOperation = 'destination-out';
    context.beginPath();
    context.moveTo(40, 35.5);
    context.lineTo(40, 64.5);
    context.lineTo(65, 50);
    context.closePath();
    context.fill();
    context.globalCompositeOperation = 'source-over';
  },

  instagram(context) {
    context.lineWidth = 8.5;
    roundedRect(context, 11, 11, 78, 78, 23);
    context.stroke();
    context.beginPath();
    context.arc(50, 50, 18, 0, Math.PI * 2);
    context.stroke();
    context.beginPath();
    context.arc(71, 29, 5.2, 0, Math.PI * 2);
    context.fill();
  },

  tiktok(context) {
    context.lineWidth = 12.5;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.beginPath();
    context.arc(38, 67, 15, 0, Math.PI * 2); // the note's head, hollow
    context.stroke();
    context.beginPath();
    context.moveTo(53, 67);
    context.lineTo(53, 13); // stem
    context.stroke();
    context.beginPath();
    context.moveTo(53, 15);
    context.quadraticCurveTo(56, 33, 77, 35); // flag
    context.stroke();
  },

  pinterest(context) {
    context.beginPath();
    context.arc(50, 50, 44, 0, Math.PI * 2);
    context.fill();
    context.globalCompositeOperation = 'destination-out';
    context.lineWidth = 8;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(41, 81);
    context.lineTo(52, 43);
    context.moveTo(36, 57);
    context.bezierCurveTo(21, 44, 36, 22, 55, 24);
    context.bezierCurveTo(80, 25, 80, 62, 57, 64);
    context.quadraticCurveTo(48, 64, 49, 55);
    context.stroke();
    context.globalCompositeOperation = 'source-over';
  },
};

function roundedRect(context, x, y, width, height, radius) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}

/**
 * Points (relative to the logo's centre) where dots go to draw a logo as
 * large as fits in `width` × `height`, one every `spacing` pixels. The logo
 * is cropped to its own bounds first, so wide and tall marks both fill the area.
 */
export function sampleLogo(id, width, height, spacing) {
  const resolution = 240;
  const canvas = document.createElement('canvas');
  canvas.width = resolution;
  canvas.height = resolution;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.scale(resolution / 100, resolution / 100);
  context.fillStyle = '#fff';
  context.strokeStyle = '#fff';
  LOGOS[id](context);

  const alpha = context.getImageData(0, 0, resolution, resolution).data;
  const inside = (x, y) => alpha[(y * resolution + x) * 4 + 3] > 140;

  let [left, top, right, bottom] = [resolution, resolution, 0, 0];
  for (let y = 0; y < resolution; y += 1) {
    for (let x = 0; x < resolution; x += 1) {
      if (!inside(x, y)) continue;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  }

  const scale = Math.min(width / (right - left), height / (bottom - top)); // screen px per source px
  const columns = Math.max(4, Math.floor(((right - left) * scale) / spacing));
  const rows = Math.max(4, Math.floor(((bottom - top) * scale) / spacing));
  const points = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = Math.floor(left + ((column + 0.5) * (right - left)) / columns);
      const y = Math.floor(top + ((row + 0.5) * (bottom - top)) / rows);
      if (inside(x, y)) {
        points.push([(column + 0.5 - columns / 2) * spacing, (row + 0.5 - rows / 2) * spacing]);
      }
    }
  }
  return points;
}
