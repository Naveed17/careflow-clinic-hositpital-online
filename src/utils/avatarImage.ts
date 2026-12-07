/** Square PNG data URL for doctor avatars (keeps transparency, fits local SQLite and online TEXT columns). */
export function fileToAvatarDataUrl(file: File, size = 300): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please choose an image file.'));
      return;
    }
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Could not process image.');
        const scale = Math.min(size / img.width, size / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL('image/png'));
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read that image.'));
    };
    img.src = url;
  });
}

/** Square PNG data URL for clinic logos (keeps transparency, fits settings + online TEXT). */
export function fileToClinicLogoDataUrl(file: File, size = 280): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please choose an image file.'));
      return;
    }
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Could not process image.');
        const scale = Math.min(size / img.width, size / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL('image/png'));
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read that image.'));
    };
    img.src = url;
  });
}

/**
 * Logo for prints: keeps its shape, trims white / transparent margins, fits in
 * maxW × maxH and returns a PNG data URL (small enough to store with the settings).
 */
export function fileToPrintLogoDataUrl(file: File, maxW = 640, maxH = 320): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) {
      reject(new Error('Please choose a PNG, JPG, WebP or SVG image.'));
      return;
    }
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        // 1. Draw full size and find the box that holds the drawing (not white, not transparent).
        const w0 = img.naturalWidth || img.width;
        const h0 = img.naturalHeight || img.height;
        const src = document.createElement('canvas');
        src.width = w0;
        src.height = h0;
        const sctx = src.getContext('2d');
        if (!sctx) throw new Error('Could not process image.');
        sctx.drawImage(img, 0, 0, w0, h0);
        const px = sctx.getImageData(0, 0, w0, h0).data;
        let x1 = w0, y1 = h0, x2 = -1, y2 = -1;
        for (let y = 0; y < h0; y++) {
          for (let x = 0; x < w0; x++) {
            const i = (y * w0 + x) * 4;
            const blank = px[i + 3] < 16 || (px[i] > 245 && px[i + 1] > 245 && px[i + 2] > 245);
            if (!blank) {
              if (x < x1) x1 = x;
              if (x > x2) x2 = x;
              if (y < y1) y1 = y;
              if (y > y2) y2 = y;
            }
          }
        }
        if (x2 < 0) throw new Error('The image looks empty.');
        const pad = Math.round(Math.max(x2 - x1, y2 - y1) * 0.02);
        x1 = Math.max(0, x1 - pad); y1 = Math.max(0, y1 - pad);
        x2 = Math.min(w0 - 1, x2 + pad); y2 = Math.min(h0 - 1, y2 + pad);
        const cw = x2 - x1 + 1;
        const ch = y2 - y1 + 1;
        // 2. Scale the trimmed box into maxW × maxH.
        const scale = Math.min(1, maxW / cw, maxH / ch);
        const out = document.createElement('canvas');
        out.width = Math.max(1, Math.round(cw * scale));
        out.height = Math.max(1, Math.round(ch * scale));
        const octx = out.getContext('2d');
        if (!octx) throw new Error('Could not process image.');
        octx.imageSmoothingQuality = 'high';
        octx.drawImage(src, x1, y1, cw, ch, 0, 0, out.width, out.height);
        resolve(out.toDataURL('image/png'));
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read that image.'));
    };
    img.src = url;
  });
}

/** The two main colours of a logo (ignores white, grey and transparent), most used first. */
export function logoMainColors(dataUrl: string): Promise<string[]> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const size = 96;
      const c = document.createElement('canvas');
      const scale = Math.min(1, size / Math.max(img.width, img.height));
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      const ctx = c.getContext('2d');
      if (!ctx) return resolve([]);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
      for (let i = 0; i < d.length; i += 4) {
        const [r, g, b, a] = [d[i], d[i + 1], d[i + 2], d[i + 3]];
        if (a < 128) continue;
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        if (max > 235 && min > 235) continue; // white
        if (max - min < 28) continue; // grey / black-ish
        const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
        const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
        e.n++; e.r += r; e.g += g; e.b += b;
        buckets.set(key, e);
      }
      const hex = (e: { n: number; r: number; g: number; b: number }) =>
        `#${[e.r, e.g, e.b].map((v) => Math.round(v / e.n).toString(16).padStart(2, '0')).join('')}`;
      const sorted = [...buckets.values()].sort((a, b) => b.n - a.n);
      const out: string[] = [];
      for (const e of sorted) {
        const h = hex(e);
        const far = out.every((o) => {
          const dist = [1, 3, 5].reduce((s, k) => s + Math.abs(parseInt(o.slice(k, k + 2), 16) - parseInt(h.slice(k, k + 2), 16)), 0);
          return dist > 120;
        });
        if (far) out.push(h);
        if (out.length === 2) break;
      }
      resolve(out);
    };
    img.onerror = () => resolve([]);
    img.src = dataUrl;
  });
}
