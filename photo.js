/* Studio photo local : recadrage 3:4, compression, retrait des métadonnées, empreinte anti-doublon. */
(function () {
  'use strict';
  const load = file => new Promise((ok, ko) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => ok({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); ko(new Error('Photo illisible ici. Si elle est en HEIC, ajoute-la depuis l\'iPhone ou convertis-la en JPEG.')); };
    img.src = url;
  });
  function hash(img) {
    const c = document.createElement('canvas'); c.width = 9; c.height = 8;
    const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, 9, 8);
    const d = x.getImageData(0, 0, 9, 8).data, g = i => d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
    let bits = '', out = '';
    for (let r = 0; r < 8; r++) for (let k = 0; k < 8; k++) bits += g(r * 9 + k) > g(r * 9 + k + 1) ? 1 : 0;
    for (let i = 0; i < 64; i += 4) out += parseInt(bits.slice(i, i + 4), 2).toString(16);
    return out;
  }
  async function clean(file) {
    const { img, url } = await load(file);
    try {
      const w = img.naturalWidth, h = img.naturalHeight, R = 3 / 4;
      const cw = w / h > R ? Math.round(h * R) : w, ch = w / h > R ? h : Math.round(w / R);
      const H = Math.min(1600, ch), W = Math.round(H * R);
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
      x.drawImage(img, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, W, H);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.88));
      if (!blob) throw new Error('Conversion impossible.');
      const u8 = Core.stripMetadata(new Uint8Array(await blob.arrayBuffer()));
      if (Core.hasMetadata(u8)) throw new Error('Des métadonnées restent dans la photo.');
      return { data: u8.buffer, type: 'image/jpeg', hash: hash(c), width: W, height: H };
    } finally { URL.revokeObjectURL(url); }
  }
  // Image IA : gardée telle quelle, on calcule seulement son empreinte.
  async function keep(file) {
    const { img, url } = await load(file);
    try { return { data: await file.arrayBuffer(), type: file.type || 'image/jpeg', hash: hash(img) }; } finally { URL.revokeObjectURL(url); }
  }
  // Copie réduite en base64, pour l'IA. Le côté le plus long fait au plus `max` pixels, sans métadonnées.
  async function small(file, max) {
    const { img, url } = await load(file);
    try {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.82).split(',')[1];
    } finally { URL.revokeObjectURL(url); }
  }
  window.Photo = { clean, keep, small };
})();
