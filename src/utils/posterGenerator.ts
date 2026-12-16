import { MonthlyThemeStyle } from '../themes/monthlyThemes';

export interface MemoryItem {
  id: string;
  year: number;
  month: number;
  entry_date: string;
  title: string;
  caption: string;
  sticker: string;
  image_key: string;
  tilt: number;
  sparkles: number;
}

export async function generateMonthlyPosterBlobUrl(
  theme: MonthlyThemeStyle,
  customThemeName: string,
  year: number,
  memories: MemoryItem[]
): Promise<string> {
  // Base logical layout is 1080x1520; SCALE = 2 outputs true 2160x3040 Ultra-HD
  const BASE_W = 1080;
  const BASE_H = 1520;
  const SCALE = 2;

  const canvas = document.createElement('canvas');
  canvas.width = BASE_W * SCALE;
  canvas.height = BASE_H * SCALE;

  const ctx = canvas.getContext('2d')!;
  ctx.scale(SCALE, SCALE);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // 1. Background fill & crisp polka dots
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, BASE_W, BASE_H);

  ctx.fillStyle = theme.accent + '22';
  for (let x = 28; x < BASE_W; x += 42) {
    for (let y = 28; y < BASE_H; y += 42) {
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 2. Dashed inner scrapbook border
  ctx.strokeStyle = theme.accent + '66';
  ctx.lineWidth = 4;
  ctx.setLineDash([12, 10]);
  ctx.strokeRect(36, 36, BASE_W - 72, BASE_H - 72);
  ctx.setLineDash([]);

  // 3. Header
  ctx.fillStyle = theme.accent;
  ctx.font = 'bold 24px Quicksand, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`✦ ${customThemeName.toUpperCase()} ✦`, BASE_W / 2, 108);

  ctx.fillStyle = theme.text;
  ctx.font = 'bold 64px Fraunces, Georgia, serif';
  ctx.fillText(`${theme.fullName} ${year}`, BASE_W / 2, 178);

  ctx.font = 'italic 32px Caveat, cursive';
  ctx.fillStyle = theme.text + 'CC';
  ctx.fillText(`"${theme.quote}"`, BASE_W / 2, 226);

  // 4. Render up to 4 featured Polaroids in a 2x2 scrapbook grid
  const featured = memories.slice(0, 4);
  const positions = [
    { x: 105, y: 280, rot: -0.04 },
    { x: 565, y: 295, rot: 0.035 },
    { x: 115, y: 820, rot: 0.03 },
    { x: 560, y: 805, rot: -0.035 },
  ];

  for (let i = 0; i < featured.length; i++) {
    const item = featured[i];
    const pos = positions[i];
    const cardW = 410;
    const cardH = 475;

    ctx.save();
    ctx.translate(pos.x + cardW / 2, pos.y + cardH / 2);
    ctx.rotate(pos.rot);
    ctx.translate(-cardW / 2, -cardH / 2);

    // Polaroid card & shadow
    ctx.shadowColor = 'rgba(0, 0, 0, 0.12)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, cardW, cardH);
    ctx.shadowColor = 'transparent';

    // High-res photo draw
    try {
      const img = await loadImage(`/api/images/${item.image_key}`);
      const pad = 22;
      const imgW = cardW - pad * 2;
      const imgH = 325;
      drawCoverImage(ctx, img, pad, pad, imgW, imgH);
    } catch {
      ctx.fillStyle = theme.accentSoft;
      ctx.fillRect(22, 22, cardW - 44, 325);
    }

    // Washi tape strip
    ctx.fillStyle = theme.tape + 'CC';
    ctx.fillRect(cardW / 2 - 55, -14, 110, 28);

    // Caption & Date
    ctx.fillStyle = theme.text;
    ctx.textAlign = 'left';
    ctx.font = 'bold 28px Caveat, cursive';
    ctx.fillText(`${item.sticker} ${item.title.slice(0, 26)}`, 24, 392);

    ctx.fillStyle = theme.text + '99';
    ctx.font = '600 18px Quicksand, sans-serif';
    ctx.fillText(`${item.entry_date}  •  ✦ ${item.sparkles}`, 24, 434);

    ctx.restore();
  }

  // 5. Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = theme.text + 'AA';
  ctx.font = '600 22px Quicksand, sans-serif';
  ctx.fillText(
    `💿 ${theme.song}   •   ${memories.length} Memories Saved`,
    BASE_W / 2,
    1442
  );

  // Export as Ultra-HD JPEG (0.96 quality)
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return reject(new Error('Failed to generate HD JPEG'));
        resolve(URL.createObjectURL(blob));
      },
      'image/jpeg',
      0.96
    );
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const ratio = Math.max(w / img.width, h / img.height);
  const nw = img.width * ratio;
  const nh = img.height * ratio;
  const cx = (w - nw) / 2;
  const cy = (h - nh) / 2;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(img, x + cx, y + cy, nw, nh);
  ctx.restore();
}
