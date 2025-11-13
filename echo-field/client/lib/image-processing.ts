export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DetectedObject {
  id: string;
  class: string;
  bbox: BoundingBox;
  confidence: number;
  pixels?: number; // Number of pixels in the object
  mask?: number[][]; // Segmentation mask polygon points [[x1, y1], [x2, y2], ...]
  maskData?: ImageData; // Pre-computed mask image data for faster recoloring
}

export function getBoundingBoxPixels(
  canvas: HTMLCanvasElement,
  bbox: BoundingBox,
  scale: number
): Uint8ClampedArray {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not get canvas context');

  const scaledX = bbox.x * scale;
  const scaledY = bbox.y * scale;
  const scaledWidth = bbox.width * scale;
  const scaledHeight = bbox.height * scale;

  const imageData = ctx.getImageData(
    scaledX,
    scaledY,
    scaledWidth,
    scaledHeight
  );
  return imageData.data;
}

// Improved recolor function with mask support for segmentation models
export function recolorSelectedObject(
  canvas: HTMLCanvasElement,
  bbox: BoundingBox,
  color: { r: number; g: number; b: number },
  mask?: number[][] // Optional segmentation mask polygon points
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not get canvas context');

  // Ensure coordinates are within canvas bounds
  const x = Math.max(0, Math.round(bbox.x));
  const y = Math.max(0, Math.round(bbox.y));
  const width = Math.min(Math.round(bbox.width), canvas.width - x);
  const height = Math.min(Math.round(bbox.height), canvas.height - y);

  if (width <= 0 || height <= 0) return;

  // Get image data for the bounding box
  const imageData = ctx.getImageData(x, y, width, height);
  const data = imageData.data;
  const originalData = new Uint8ClampedArray(data);

  // STEP 1: Improved background detection using corner and edge sampling
  const edgeColors: Array<{ r: number; g: number; b: number }> = [];
  const sampleSize = Math.max(5, Math.min(20, Math.floor(width / 8), Math.floor(height / 8)));

  // Sample corners (most likely to be background)
  const corners = [
    [0, 0], // top-left
    [width - 1, 0], // top-right
    [0, height - 1], // bottom-left
    [width - 1, height - 1], // bottom-right
  ];
  
  corners.forEach(([px, py]) => {
    const idx = (py * width + px) * 4;
    if (originalData[idx + 3] > 100) { // Only non-transparent pixels
      edgeColors.push({
        r: originalData[idx],
        g: originalData[idx + 1],
        b: originalData[idx + 2],
      });
    }
  });

  // Sample edges more thoroughly
  for (let i = 0; i < sampleSize; i++) {
    const positions = [
      [Math.floor((i / sampleSize) * width), 0], // top edge
      [Math.floor((i / sampleSize) * width), height - 1], // bottom edge
      [0, Math.floor((i / sampleSize) * height)], // left edge
      [width - 1, Math.floor((i / sampleSize) * height)], // right edge
    ];
    
    positions.forEach(([px, py]) => {
      const idx = (py * width + px) * 4;
      if (originalData[idx + 3] > 100) { // Only non-transparent pixels
        edgeColors.push({
          r: originalData[idx],
          g: originalData[idx + 1],
          b: originalData[idx + 2],
        });
      }
    });
  }

  // Find the most common edge color (background) using clustering
  let backgroundColor = { r: 200, g: 200, b: 200 }; // Default to gray
  if (edgeColors.length > 0) {
    const colorGroups: Array<{ r: number; g: number; b: number; count: number }> = [];
    const COLOR_CLUSTER_TOLERANCE = 30;
    
    edgeColors.forEach((c) => {
      let foundGroup = false;
      for (const group of colorGroups) {
        const dist = colorDistance(c.r, c.g, c.b, group.r, group.g, group.b);
        if (dist < COLOR_CLUSTER_TOLERANCE) {
          const total = group.count + 1;
          group.r = Math.round((group.r * group.count + c.r) / total);
          group.g = Math.round((group.g * group.count + c.g) / total);
          group.b = Math.round((group.b * group.count + c.b) / total);
          group.count = total;
          foundGroup = true;
          break;
        }
      }
      if (!foundGroup) {
        colorGroups.push({ ...c, count: 1 });
      }
    });

    // Find the largest group (most common background color)
    let maxCount = 0;
    colorGroups.forEach((group) => {
      if (group.count > maxCount) {
        maxCount = group.count;
        backgroundColor = { r: group.r, g: group.g, b: group.b };
      }
    });
  }

  // STEP 2: Find object pixels using improved flood fill
  const BACKGROUND_TOLERANCE = 50;
  const COLOR_TOLERANCE = 50;
  const visited = new Uint8Array(width * height);

  // Find starting point (center or first non-background pixel)
  const centerX = Math.floor(width / 2);
  const centerY = Math.floor(height / 2);
  let startX = centerX;
  let startY = centerY;

  const centerIdx = (centerY * width + centerX) * 4;
  const centerAlpha = originalData[centerIdx + 3];
  const centerR = originalData[centerIdx];
  const centerG = originalData[centerIdx + 1];
  const centerB = originalData[centerIdx + 2];

  // If center is background, find first non-background pixel
  if (centerAlpha > 100) {
    const distToBg = colorDistance(centerR, centerG, centerB, backgroundColor.r, backgroundColor.g, backgroundColor.b);
    if (distToBg <= BACKGROUND_TOLERANCE) {
      // Center is background, find object pixel
      outerLoop: for (let py = 0; py < height; py++) {
        for (let px = 0; px < width; px++) {
          const idx = (py * width + px) * 4;
          const alpha = originalData[idx + 3];
          if (alpha > 100) {
            const r = originalData[idx];
            const g = originalData[idx + 1];
            const b = originalData[idx + 2];
            const distToBg = colorDistance(r, g, b, backgroundColor.r, backgroundColor.g, backgroundColor.b);
            if (distToBg > BACKGROUND_TOLERANCE) {
              startX = px;
              startY = py;
              break outerLoop;
            }
          }
        }
      }
    }
  }

  // Flood fill to find all object pixels
  const floodFill = (startX: number, startY: number) => {
    const queue: Array<[number, number]> = [[startX, startY]];
    const pixelIndices = new Set<number>();
    const MAX_PIXELS = (width * height * 0.9); // Object can be up to 90% of bounding box
    
    const startIdx = (startY * width + startX) * 4;
    const startR = originalData[startIdx];
    const startG = originalData[startIdx + 1];
    const startB = originalData[startIdx + 2];
    const startAlpha = originalData[startIdx + 3];
    
    if (startAlpha < 50) return pixelIndices; // Skip transparent pixels

    while (queue.length > 0 && pixelIndices.size < MAX_PIXELS) {
      const [px, py] = queue.shift()!;

      if (px < 0 || px >= width || py < 0 || py >= height) continue;

      const visitedIdx = py * width + px;
      if (visited[visitedIdx]) continue;
      visited[visitedIdx] = 1;

      const idx = visitedIdx * 4;
      const alpha = originalData[idx + 3];

      // Skip transparent pixels
      if (alpha < 50) continue;

      const r = originalData[idx];
      const g = originalData[idx + 1];
      const b = originalData[idx + 2];

      // Check distance to background and object color
      const distToBg = colorDistance(r, g, b, backgroundColor.r, backgroundColor.g, backgroundColor.b);
      const distToObject = colorDistance(r, g, b, startR, startG, startB);
      
      // Pixel is part of object if:
      // 1. It's significantly different from background
      // 2. AND it's similar to the object color OR very different from background
      const isObjectPixel = distToBg > BACKGROUND_TOLERANCE && 
                           (distToObject < COLOR_TOLERANCE || distToBg > BACKGROUND_TOLERANCE * 1.3);

      if (isObjectPixel) {
        pixelIndices.add(idx);
        // Add neighboring pixels (8-connectivity for better coverage)
        queue.push(
          [px + 1, py],
          [px - 1, py],
          [px, py + 1],
          [px, py - 1],
          [px + 1, py + 1],
          [px - 1, py - 1],
          [px + 1, py - 1],
          [px - 1, py + 1]
        );
      }
    }

    return pixelIndices;
  };

  // STEP 3: Determine which pixels to recolor
  let objectPixels: Set<number>;
  
  // --- Enhancement: Use mask if available for precise segmentation-based recoloring ---
  if (mask && mask.length > 0) {
    // Use mask polygon to determine which pixels to recolor
    // Create a path from mask polygon and check if pixels are inside
    objectPixels = new Set<number>();
    
    // Create a temporary canvas to draw the mask and extract pixels
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = width;
    maskCanvas.height = height;
    const maskCtx = maskCanvas.getContext('2d');
    
    if (maskCtx) {
      // Draw mask polygon
      maskCtx.beginPath();
      const firstPoint = mask[0];
      maskCtx.moveTo(firstPoint[0] - x, firstPoint[1] - y);
      
      for (let i = 1; i < mask.length; i++) {
        maskCtx.lineTo(mask[i][0] - x, mask[i][1] - y);
      }
      maskCtx.closePath();
      maskCtx.fillStyle = 'white';
      maskCtx.fill();
      
      // Get mask image data
      const maskImageData = maskCtx.getImageData(0, 0, width, height);
      const maskData = maskImageData.data;
      
      // Find all pixels inside the mask
      for (let py = 0; py < height; py++) {
        for (let px = 0; px < width; px++) {
          const maskIdx = (py * width + px) * 4;
          // Check if pixel is inside mask (white = inside)
          if (maskData[maskIdx] > 128) {
            const pixelIdx = (py * width + px) * 4;
            const alpha = originalData[pixelIdx + 3];
            // Only include non-transparent pixels
            if (alpha > 50) {
              objectPixels.add(pixelIdx);
            }
          }
        }
      }
    } else {
      // Fallback to flood fill if mask canvas creation fails
      objectPixels = floodFill(startX, startY);
    }
  } else {
    // No mask available, use flood fill
    objectPixels = floodFill(startX, startY);
  }

  // STEP 4: Recolor object pixels with luminance-based blending
  // This preserves shading and texture while applying the new color
  objectPixels.forEach((idx) => {
    const originalR = originalData[idx];
    const originalG = originalData[idx + 1];
    const originalB = originalData[idx + 2];
    const originalAlpha = originalData[idx + 3];

    // Calculate luminance to preserve shading
    // Using standard luminance formula: 0.299*R + 0.587*G + 0.114*B
    const originalLuminance = (0.299 * originalR + 0.587 * originalG + 0.114 * originalB) / 255;
    
    // Calculate target luminance for the new color
    const targetLuminance = (0.299 * color.r + 0.587 * color.g + 0.114 * color.b) / 255;
    
    // Preserve luminance ratio to maintain shading
    if (targetLuminance > 0.01 && originalLuminance > 0.01) {
      const luminanceRatio = originalLuminance / targetLuminance;
      
      // Apply color with preserved luminance
      data[idx] = Math.min(255, Math.max(0, Math.round(color.r * luminanceRatio)));
      data[idx + 1] = Math.min(255, Math.max(0, Math.round(color.g * luminanceRatio)));
      data[idx + 2] = Math.min(255, Math.max(0, Math.round(color.b * luminanceRatio)));
    } else {
      // Fallback: direct color application for very dark/light cases
      data[idx] = color.r;
      data[idx + 1] = color.g;
      data[idx + 2] = color.b;
    }
    
    // Preserve original alpha to maintain transparency
    data[idx + 3] = originalAlpha;
  });

  ctx.putImageData(imageData, x, y);
}

export function paintObjectWithColor(
  canvas: HTMLCanvasElement,
  bbox: BoundingBox,
  scale: number,
  color: { r: number; g: number; b: number; a: number }
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not get canvas context');

  const scaledX = Math.round(bbox.x * scale);
  const scaledY = Math.round(bbox.y * scale);
  const scaledWidth = Math.round(bbox.width * scale);
  const scaledHeight = Math.round(bbox.height * scale);

  // Ensure coordinates are within canvas bounds
  const x = Math.max(0, scaledX);
  const y = Math.max(0, scaledY);
  const width = Math.min(scaledWidth, canvas.width - x);
  const height = Math.min(scaledHeight, canvas.height - y);

  if (width <= 0 || height <= 0) return;

  // Get image data for the bounding box
  const imageData = ctx.getImageData(x, y, width, height);
  const data = imageData.data;
  const originalData = new Uint8ClampedArray(data);

  // STEP 1: Improved background detection using corner and edge sampling
  // Sample corners and edges more thoroughly to identify background
  const edgeColors: Array<{ r: number; g: number; b: number }> = [];
  const sampleSize = Math.max(5, Math.min(20, Math.floor(width / 8), Math.floor(height / 8)));

  // Sample corners (most likely to be background)
  const corners = [
    [0, 0], // top-left
    [width - 1, 0], // top-right
    [0, height - 1], // bottom-left
    [width - 1, height - 1], // bottom-right
  ];
  
  corners.forEach(([px, py]) => {
    const idx = (py * width + px) * 4;
    if (originalData[idx + 3] > 100) {
      edgeColors.push({
        r: originalData[idx],
        g: originalData[idx + 1],
        b: originalData[idx + 2],
      });
    }
  });

  // Sample edges more thoroughly
  for (let i = 0; i < sampleSize; i++) {
    const positions = [
      [Math.floor((i / sampleSize) * width), 0], // top edge
      [Math.floor((i / sampleSize) * width), height - 1], // bottom edge
      [0, Math.floor((i / sampleSize) * height)], // left edge
      [width - 1, Math.floor((i / sampleSize) * height)], // right edge
    ];
    
    positions.forEach(([px, py]) => {
      const idx = (py * width + px) * 4;
      if (originalData[idx + 3] > 100) {
        edgeColors.push({
          r: originalData[idx],
          g: originalData[idx + 1],
          b: originalData[idx + 2],
        });
      }
    });
  }

  // Find the most common edge color (background) using better clustering
  let backgroundColor = { r: 200, g: 200, b: 200 }; // Default to gray
  if (edgeColors.length > 0) {
    // Use k-means-like approach: group similar colors together
    const colorGroups: Array<{ r: number; g: number; b: number; count: number }> = [];
    const COLOR_CLUSTER_TOLERANCE = 30;
    
    edgeColors.forEach((c) => {
      let foundGroup = false;
      for (const group of colorGroups) {
        const dist = colorDistance(c.r, c.g, c.b, group.r, group.g, group.b);
        if (dist < COLOR_CLUSTER_TOLERANCE) {
          // Add to existing group (weighted average)
          const total = group.count + 1;
          group.r = Math.round((group.r * group.count + c.r) / total);
          group.g = Math.round((group.g * group.count + c.g) / total);
          group.b = Math.round((group.b * group.count + c.b) / total);
          group.count = total;
          foundGroup = true;
          break;
        }
      }
      if (!foundGroup) {
        colorGroups.push({ ...c, count: 1 });
      }
    });

    // Find the largest group (most common background color)
    let maxCount = 0;
    colorGroups.forEach((group) => {
      if (group.count > maxCount) {
        maxCount = group.count;
        backgroundColor = { r: group.r, g: group.g, b: group.b };
      }
    });
  }

  // STEP 2: Find object color by looking for pixels that differ from background
  const BACKGROUND_TOLERANCE = 50; // Increased tolerance for better object detection
  let objectColor = { r: 128, g: 128, b: 128 };
  let found = false;

  // Try center first
  const centerX = Math.floor(width / 2);
  const centerY = Math.floor(height / 2);
  const centerIdx = (centerY * width + centerX) * 4;

  const centerAlpha = originalData[centerIdx + 3];
  const centerR = originalData[centerIdx];
  const centerG = originalData[centerIdx + 1];
  const centerB = originalData[centerIdx + 2];

  if (centerAlpha > 100) {
    const distToBg = colorDistance(centerR, centerG, centerB, backgroundColor.r, backgroundColor.g, backgroundColor.b);
    if (distToBg > BACKGROUND_TOLERANCE) {
      objectColor = { r: centerR, g: centerG, b: centerB };
      found = true;
    }
  }

  // If center didn't work, search for first non-background pixel
  if (!found) {
    outerLoop: for (let py = 0; py < height; py++) {
      for (let px = 0; px < width; px++) {
        const idx = (py * width + px) * 4;
        const alpha = originalData[idx + 3];

        if (alpha > 100) {
          const r = originalData[idx];
          const g = originalData[idx + 1];
          const b = originalData[idx + 2];

          const distToBg = colorDistance(r, g, b, backgroundColor.r, backgroundColor.g, backgroundColor.b);
          if (distToBg > BACKGROUND_TOLERANCE) {
            objectColor = { r, g, b };
            found = true;
            break outerLoop;
          }
        }
      }
    }
  }

  // STEP 3: Use improved flood fill to find all connected object pixels
  const COLOR_TOLERANCE = 50;
  const visited = new Uint8Array(width * height);

  const floodFill = (startX: number, startY: number) => {
    const queue: Array<[number, number]> = [[startX, startY]];
    const pixelIndices = new Set<number>();
    const MAX_PIXELS = (width * height * 0.85); // Object can be up to 85% of bounding box
    
    // Get the starting pixel color to use as reference
    const startIdx = (startY * width + startX) * 4;
    const startR = originalData[startIdx];
    const startG = originalData[startIdx + 1];
    const startB = originalData[startIdx + 2];
    const startAlpha = originalData[startIdx + 3];
    
    // Skip if starting pixel is too transparent
    if (startAlpha < 50) return pixelIndices;

    while (queue.length > 0 && pixelIndices.size < MAX_PIXELS) {
      const [px, py] = queue.shift()!;

      if (px < 0 || px >= width || py < 0 || py >= height) continue;

      const visitedIdx = py * width + px;
      if (visited[visitedIdx]) continue;
      visited[visitedIdx] = 1;

      const idx = visitedIdx * 4;
      const alpha = originalData[idx + 3];

      // Skip fully transparent pixels
      if (alpha < 50) continue;

      const r = originalData[idx];
      const g = originalData[idx + 1];
      const b = originalData[idx + 2];

      // Check distance to background - must be significantly different
      const distToBg = colorDistance(r, g, b, backgroundColor.r, backgroundColor.g, backgroundColor.b);
      
      // Also check similarity to starting pixel color (object color consistency)
      const distToObject = colorDistance(r, g, b, startR, startG, startB);
      
      // Pixel is part of object if:
      // 1. It's significantly different from background (primary check)
      // 2. AND it's similar to the object color OR very different from background
      const isObjectPixel = distToBg > BACKGROUND_TOLERANCE && 
                           (distToObject < COLOR_TOLERANCE || distToBg > BACKGROUND_TOLERANCE * 1.3);

      if (isObjectPixel) {
        pixelIndices.add(idx);
        // Add neighboring pixels to queue (4-connectivity for more precise boundaries)
        queue.push(
          [px + 1, py],
          [px - 1, py],
          [px, py + 1],
          [px, py - 1]
        );
      }
    }

    return pixelIndices;
  };

  // Find all object pixels using flood fill from center
  const objectPixels = floodFill(centerX, centerY);

  // If flood fill found nothing significant, try from first non-bg pixel
  if (objectPixels.size < 50) {
    visited.fill(0);
    for (let py = 0; py < height; py++) {
      for (let px = 0; px < width; px++) {
        const idx = (py * width + px) * 4;
        const alpha = originalData[idx + 3];
        if (alpha > 100) {
          const r = originalData[idx];
          const g = originalData[idx + 1];
          const b = originalData[idx + 2];
          const distToBg = colorDistance(r, g, b, backgroundColor.r, backgroundColor.g, backgroundColor.b);
          if (distToBg > BACKGROUND_TOLERANCE) {
            const newPixels = floodFill(px, py);
            if (newPixels.size > objectPixels.size) {
              objectPixels.clear();
              newPixels.forEach((p) => objectPixels.add(p));
            }
            break;
          }
        }
      }
      if (objectPixels.size > 100) break;
    }
  }

  // STEP 4: Recolor only the object pixels while preserving luminance
  objectPixels.forEach((idx) => {
    const originalR = originalData[idx];
    const originalG = originalData[idx + 1];
    const originalB = originalData[idx + 2];
    const originalAlpha = originalData[idx + 3];

    // Calculate luminance to preserve shading
    const luminance = (0.299 * originalR + 0.587 * originalG + 0.114 * originalB) / 255;
    const colorBrightness = (0.299 * color.r + 0.587 * color.g + 0.114 * color.b) / 255;
    const factor = colorBrightness > 0.01 ? luminance / colorBrightness : 1;

    data[idx] = Math.min(255, Math.max(0, Math.round(color.r * factor)));
    data[idx + 1] = Math.min(255, Math.max(0, Math.round(color.g * factor)));
    data[idx + 2] = Math.min(255, Math.max(0, Math.round(color.b * factor)));
    data[idx + 3] = originalAlpha;
  });

  ctx.putImageData(imageData, x, y);
}

export function drawBoundingBox(
  canvas: HTMLCanvasElement,
  bbox: BoundingBox,
  scale: number,
  color: string = '#00ff00',
  lineWidth: number = 2
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not get canvas context');

  const scaledX = bbox.x * scale;
  const scaledY = bbox.y * scale;
  const scaledWidth = bbox.width * scale;
  const scaledHeight = bbox.height * scale;

  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.strokeRect(scaledX, scaledY, scaledWidth, scaledHeight);
}

export function downloadCanvas(
  canvas: HTMLCanvasElement,
  filename: string = 'painted-image.png'
): void {
  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = filename;
  link.click();
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!result) {
    return { r: 255, g: 255, b: 255 };
  }
  return {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16),
  };
}

// Color distance in RGB space
function colorDistance(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

// Detect objects using color clustering and contour detection
export function detectObjectsByColor(canvas: HTMLCanvasElement): DetectedObject[] {
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;
  const width = canvas.width;
  const height = canvas.height;

  // Create a visited map
  const visited = new Uint8Array(width * height);
  const objects: DetectedObject[] = [];
  let objectId = 0;

  // Flood fill algorithm to find connected regions of similar colors
  const floodFill = (
    startX: number,
    startY: number,
    threshold: number = 30
  ): { pixels: Array<[number, number]>; color: [number, number, number] } => {
    const pixels: Array<[number, number]> = [];
    const queue: Array<[number, number]> = [[startX, startY]];
    const startIdx = (startY * width + startX) * 4;
    const startR = data[startIdx];
    const startG = data[startIdx + 1];
    const startB = data[startIdx + 2];
    const startA = data[startIdx + 3];

    // Skip if transparent or very faint
    if (startA < 30) return { pixels, color: [startR, startG, startB] };

    while (queue.length > 0) {
      const [x, y] = queue.shift()!;

      if (x < 0 || x >= width || y < 0 || y >= height) continue;
      if (visited[y * width + x]) continue;

      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];

      // Skip transparent pixels
      if (a < 30) continue;

      // Check color similarity
      if (
        colorDistance(r, g, b, startR, startG, startB) > threshold
      ) {
        continue;
      }

      visited[y * width + x] = 1;
      pixels.push([x, y]);

      // Add neighbors to queue
      queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }

    return { pixels, color: [startR, startG, startB] };
  };

  // Find all distinct color regions
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const a = data[idx + 3];

      if (!visited[y * width + x] && a > 30) {
        const result = floodFill(x, y, 50); // More lenient threshold

        // Only consider regions with enough pixels to be objects (lowered threshold)
        if (result.pixels.length > 50) {
          // Calculate bounding box
          let minX = width,
            minY = height,
            maxX = 0,
            maxY = 0;

          result.pixels.forEach(([px, py]) => {
            minX = Math.min(minX, px);
            minY = Math.min(minY, py);
            maxX = Math.max(maxX, px);
            maxY = Math.max(maxY, py);
          });

          const bbox: BoundingBox = {
            x: minX,
            y: minY,
            width: maxX - minX,
            height: maxY - minY,
          };

          // Ensure minimum bounding box size
          if (bbox.width < 5 || bbox.height < 5) continue;

          // Get the dominant color name
          const [r, g, b] = result.color;
          const colorName = getColorName(r, g, b);

          objects.push({
            id: `color-obj-${objectId++}`,
            class: colorName,
            bbox,
            confidence: Math.min(1, result.pixels.length / 5000),
            pixels: result.pixels.length,
          });
        }
      }
    }
  }

  return objects;
}

// Get a human-readable color name from RGB values
function getColorName(r: number, g: number, b: number): string {
  const colors: Array<{
    name: string;
    r: number;
    g: number;
    b: number;
  }> = [
    { name: 'Red', r: 255, g: 0, b: 0 },
    { name: 'Orange', r: 255, g: 165, b: 0 },
    { name: 'Yellow', r: 255, g: 255, b: 0 },
    { name: 'Green', r: 0, g: 128, b: 0 },
    { name: 'Blue', r: 0, g: 0, b: 255 },
    { name: 'Purple', r: 128, g: 0, b: 128 },
    { name: 'Pink', r: 255, g: 192, b: 203 },
    { name: 'Brown', r: 165, g: 42, b: 42 },
    { name: 'Gray', r: 128, g: 128, b: 128 },
  ];

  let closestColor = colors[0];
  let closestDistance = Infinity;

  colors.forEach((color) => {
    const distance = colorDistance(r, g, b, color.r, color.g, color.b);
    if (distance < closestDistance) {
      closestDistance = distance;
      closestColor = color;
    }
  });

  return closestColor.name;
}
