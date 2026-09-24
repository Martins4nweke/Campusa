// Heuristic photo-quality check, run at capture time before a page is
// ever offered for upload — matches the same "cheap heuristic, clearly
// labeled, real model is next milestone" pattern as the no-face check in
// ProctorRuntime.jsx. Two independent signals:
//
//   Blur — Laplacian-variance edge sharpness on a downsized grayscale
//   copy. A sharp photo has strong, high-variance edge responses
//   (visible text strokes); a blurry one doesn't.
//
//   Cutoff — checks how much handwriting-dark content touches each of
//   the four frame edges. A page that's fully in frame has white/blank
//   margin at the borders; a page that ran off the edge of the shot has
//   dark content (ink) running right up to the border.
//
// Both thresholds are tuned loosely and meant to catch clearly bad
// captures, not to be a precise scanner-grade quality score — a student
// can always override and upload anyway if the heuristic is wrong.

function toGrayscale(canvas, targetW = 160) {
  const scale = targetW / canvas.width;
  const w = targetW;
  const h = Math.max(1, Math.round(canvas.height * scale));
  const small = document.createElement("canvas");
  small.width = w;
  small.height = h;
  const ctx = small.getContext("2d");
  ctx.drawImage(canvas, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const gray = new Float32Array(w * h);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    gray[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }
  return { gray, w, h };
}

function laplacianVariance(gray, w, h) {
  const lap = [];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const value =
        4 * gray[idx] - gray[idx - 1] - gray[idx + 1] - gray[idx - w] - gray[idx + w];
      lap.push(value);
    }
  }
  const mean = lap.reduce((a, b) => a + b, 0) / lap.length;
  const variance = lap.reduce((a, b) => a + (b - mean) ** 2, 0) / lap.length;
  return variance;
}

function borderDarkFraction(canvas, bandFraction = 0.04) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const bandW = Math.max(2, Math.round(w * bandFraction));
  const bandH = Math.max(2, Math.round(h * bandFraction));

  function darkFractionOf(x, y, ww, hh) {
    const { data } = ctx.getImageData(x, y, ww, hh);
    let dark = 0;
    const n = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (lum < 110) dark++; // ink/handwriting is much darker than a paper background
    }
    return dark / n;
  }

  const top = darkFractionOf(0, 0, w, bandH);
  const bottom = darkFractionOf(0, h - bandH, w, bandH);
  const left = darkFractionOf(0, 0, bandW, h);
  const right = darkFractionOf(w - bandW, 0, bandW, h);

  return Math.max(top, bottom, left, right);
}

const BLUR_VARIANCE_THRESHOLD = 90; // below this, treat as blurry
const CUTOFF_DARK_FRACTION_THRESHOLD = 0.22; // above this, content likely touches the frame edge

export function checkPhotoQuality(canvas) {
  const { gray, w, h } = toGrayscale(canvas);
  const variance = laplacianVariance(gray, w, h);
  const blurry = variance < BLUR_VARIANCE_THRESHOLD;

  const borderDark = borderDarkFraction(canvas);
  const cutoff = borderDark > CUTOFF_DARK_FRACTION_THRESHOLD;

  let flag = null;
  if (blurry && cutoff) flag = "blurry_cutoff";
  else if (blurry) flag = "blurry";
  else if (cutoff) flag = "cutoff";

  return { flag, variance, borderDark };
}
