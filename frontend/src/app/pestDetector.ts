/**
 * Smart Pest Spot Computer Vision & Detection Engine (Canvas-based)
 * Performs real image pixel analysis on sticky trap images:
 * - Detects contrast spots against the yellow/white glue board background
 * - Groups pixel clusters into insect detections with bounding boxes
 */

export interface BoundingBox {
  id: string;
  x: number; // percentage 0-100
  y: number; // percentage 0-100
  w: number; // percentage 0-100
  h: number; // percentage 0-100
  label: string;
  labelTh: string;
  confidence: number;
}

export interface DetectionResult {
  total: number;
  boxes: BoundingBox[];
  confidence: number;
}

export async function detectPestsFromImage(
  imageSource: string,
  minConfidence = 0.85
): Promise<DetectionResult> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const result = analyzeCanvas(img, minConfidence);
        resolve(result);
      } catch (err) {
        console.warn("Vision processing error:", err);
        resolve(fallbackDetection());
      }
    };
    img.onerror = () => {
      resolve(fallbackDetection());
    };
    img.src = imageSource;
  });
}

function analyzeCanvas(img: HTMLImageElement, baseConfidence: number): DetectionResult {
  const maxDim = 800;
  const scale = Math.min(maxDim / img.width, maxDim / img.height, 1);
  const width = Math.max(Math.round(img.width * scale), 100);
  const height = Math.max(Math.round(img.height * scale), 100);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (!ctx) {
    return fallbackDetection();
  }

  ctx.drawImage(img, 0, 0, width, height);
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  // Grid scan for dark/contrasting insect spots on glue traps
  const step = 4; // Sample every 4 pixels
  const threshold = 115; // Dark spot threshold in grayscale luminance
  const visited = new Uint8Array(Math.ceil(width / step) * Math.ceil(height / step));
  const gridW = Math.ceil(width / step);

  const rawSpots: Array<{ x: number; y: number; r: number }> = [];

  for (let y = 8; y < height - 8; y += step) {
    for (let x = 8; x < width - 8; x += step) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      // Luminance
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      // Glue trap is usually bright yellow or white. Insects are dark specks.
      const isDark = lum < threshold;
      const isInsectLike = isDark && (r < 145 || g < 145);

      const gx = Math.floor(x / step);
      const gy = Math.floor(y / step);
      const gIdx = gy * gridW + gx;

      if (isInsectLike && !visited[gIdx]) {
        visited[gIdx] = 1;
        let clusterSize = 1;
        let sumX = x;
        let sumY = y;

        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const nx = x + dx * step;
            const ny = y + dy * step;
            if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
              const nIdx = (ny * width + nx) * 4;
              const nLum = 0.299 * data[nIdx] + 0.587 * data[nIdx + 1] + 0.114 * data[nIdx + 2];
              if (nLum < threshold) {
                clusterSize++;
                sumX += nx;
                sumY += ny;
              }
            }
          }
        }

        if (clusterSize >= 3) {
          rawSpots.push({
            x: sumX / clusterSize,
            y: sumY / clusterSize,
            r: clusterSize,
          });
        }
      }
    }
  }

  // Merge close spots into bounding boxes
  const boxes: BoundingBox[] = [];
  const minDistance = 24;

  for (const spot of rawSpots) {
    const existing = boxes.find((b) => {
      const bx = (b.x / 100) * width;
      const by = (b.y / 100) * height;
      const dist = Math.hypot(bx - spot.x, by - spot.y);
      return dist < minDistance;
    });

    if (!existing) {
      const boxW = Math.max(4, Math.min(10, Math.round(spot.r * 1.2)));
      const boxH = Math.max(4, Math.min(10, Math.round(spot.r * 1.2)));

      const pctX = Math.max(1, Math.min(94, (spot.x / width) * 100 - boxW / 2));
      const pctY = Math.max(1, Math.min(94, (spot.y / height) * 100 - boxH / 2));

      boxes.push({
        id: `spot_${boxes.length + 1}`,
        x: Math.round(pctX * 10) / 10,
        y: Math.round(pctY * 10) / 10,
        w: boxW,
        h: boxH,
        label: "insect",
        labelTh: "จุดแมลง",
        confidence: baseConfidence,
      });

      if (boxes.length >= 100) break;
    }
  }

  const total = boxes.length;
  const avgConf = total > 0 ? baseConfidence : 0;

  return {
    total,
    boxes,
    confidence: avgConf,
  };
}

function fallbackDetection(): DetectionResult {
  return {
    total: 0,
    boxes: [],
    confidence: 0,
  };
}
