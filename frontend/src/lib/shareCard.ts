export type ShareCardTheme = 'midnight' | 'frost';

export interface ShareCardData {
  athleteName: string;
  tierLabel: string;
  dateLabel: string;
  streakDays: number;
  weeklyWorkouts: number;
  weeklyVolumeKg: number;
  caloriesConsumed: number;
  caloriesTarget: number;
  proteinG: number;
  proteinTargetG: number;
  carbsG: number;
  carbsTargetG: number;
  fatG: number;
  fatTargetG: number;
  waterMl: number;
  waterTargetMl: number;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function renderShareSnapshotDataUrl(
  data: ShareCardData,
  theme: ShareCardTheme = 'midnight'
): Promise<string> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  const dark = theme === 'midnight';
  const textPrimary = dark ? '#F8FAFC' : '#0F172A';
  const textMuted = dark ? '#94A3B8' : '#475569';
  const cardBg = dark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(255, 255, 255, 0.84)';
  const cardBorder = dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(15, 23, 42, 0.08)';
  const trackBg = dark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(15, 23, 42, 0.08)';

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, W, H);
  if (dark) {
    bg.addColorStop(0, '#050811');
    bg.addColorStop(0.5, '#0B1324');
    bg.addColorStop(1, '#070B14');
  } else {
    bg.addColorStop(0, '#EEF4FF');
    bg.addColorStop(0.5, '#F8FAFC');
    bg.addColorStop(1, '#E6F5EE');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Ambient mesh glows
  const g1 = ctx.createRadialGradient(180, 180, 20, 180, 180, 480);
  g1.addColorStop(0, dark ? 'rgba(0, 113, 227, 0.34)' : 'rgba(0, 113, 227, 0.16)');
  g1.addColorStop(1, 'transparent');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  const g2 = ctx.createRadialGradient(900, 1080, 30, 900, 1080, 520);
  g2.addColorStop(0, dark ? 'rgba(52, 199, 89, 0.25)' : 'rgba(52, 199, 89, 0.16)');
  g2.addColorStop(1, 'transparent');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);

  const pad = 64;

  // Header: Avatar + NiboGym + Athlete + Date
  const avatar = await loadImage('/nibogym-avatar.jpg');
  ctx.save();
  ctx.beginPath();
  ctx.arc(pad + 42, 92, 42, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (avatar) {
    ctx.drawImage(avatar, pad, 50, 84, 84);
  } else {
    ctx.fillStyle = '#0071E3';
    ctx.fillRect(pad, 50, 84, 84);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 36px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', pad + 42, 92);
  }
  ctx.restore();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = textPrimary;
  ctx.font = '800 34px system-ui, -apple-system, sans-serif';
  ctx.fillText(data.athleteName, pad + 104, 86);

  ctx.fillStyle = textMuted;
  ctx.font = '600 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(`NiboGym · ${data.dateLabel}`, pad + 104, 118);

  // Tier pill top-right
  const tierText = data.tierLabel.toUpperCase();
  ctx.font = '800 20px system-ui, -apple-system, sans-serif';
  const tierW = Math.max(128, ctx.measureText(tierText).width + 44);
  drawRoundedRect(ctx, W - pad - tierW, 64, tierW, 50, 25);
  ctx.fillStyle =
    tierText === 'PREMIUM' || tierText === 'PRO'
      ? 'rgba(245, 158, 11, 0.2)'
      : 'rgba(0, 113, 227, 0.16)';
  ctx.fill();
  ctx.strokeStyle =
    tierText === 'PREMIUM' || tierText === 'PRO'
      ? 'rgba(245, 158, 11, 0.45)'
      : 'rgba(0, 113, 227, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = tierText === 'PREMIUM' || tierText === 'PRO' ? '#F59E0B' : '#2997FF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(tierText, W - pad - tierW / 2, 89);

  // Hero Streak Card
  const streakY = 172;
  const streakH = 228;
  drawRoundedRect(ctx, pad, streakY, W - pad * 2, streakH, 36);
  const streakGrad = ctx.createLinearGradient(pad, streakY, W - pad, streakY + streakH);
  if (dark) {
    streakGrad.addColorStop(0, 'rgba(245, 158, 11, 0.22)');
    streakGrad.addColorStop(1, 'rgba(0, 113, 227, 0.20)');
  } else {
    streakGrad.addColorStop(0, 'rgba(245, 158, 11, 0.18)');
    streakGrad.addColorStop(1, 'rgba(0, 113, 227, 0.15)');
  }
  ctx.fillStyle = streakGrad;
  ctx.fill();
  ctx.strokeStyle = cardBorder;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#F59E0B';
  ctx.font = '800 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('🔥 DAILY MOMENTUM & STREAK', pad + 38, streakY + 54);

  ctx.fillStyle = textPrimary;
  ctx.font = '900 84px system-ui, -apple-system, sans-serif';
  const streakHeading =
    data.streakDays > 0 ? `${data.streakDays}-Day Streak` : 'Day 1 Strong';
  ctx.fillText(streakHeading, pad + 38, streakY + 146);

  ctx.fillStyle = textMuted;
  ctx.font = '600 26px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `${data.weeklyWorkouts} workouts this week · ${Math.round(data.weeklyVolumeKg).toLocaleString()} kg lifted`,
    pad + 38,
    streakY + 194
  );

  // Centerpiece Calorie & Macro Card
  const macroY = 430;
  const macroH = 440;
  drawRoundedRect(ctx, pad, macroY, W - pad * 2, macroH, 36);
  ctx.fillStyle = cardBg;
  ctx.fill();
  ctx.strokeStyle = cardBorder;
  ctx.lineWidth = 2;
  ctx.stroke();

  const calPct = Math.min(
    100,
    Math.round((data.caloriesConsumed / Math.max(1, data.caloriesTarget)) * 100)
  );
  const ringCx = pad + 170;
  const ringCy = macroY + 218;
  const ringR = 122;

  ctx.beginPath();
  ctx.arc(ringCx, ringCy, ringR, 0, Math.PI * 2);
  ctx.strokeStyle = trackBg;
  ctx.lineWidth = 26;
  ctx.stroke();

  const startAngle = -Math.PI / 2;
  const endAngle = startAngle + (Math.PI * 2 * Math.min(100, calPct)) / 100;
  ctx.beginPath();
  ctx.arc(ringCx, ringCy, ringR, startAngle, endAngle);
  ctx.strokeStyle = data.caloriesConsumed > data.caloriesTarget * 1.1 ? '#F59E0B' : '#0071E3';
  ctx.lineWidth = 26;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textPrimary;
  ctx.font = '900 54px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${calPct}%`, ringCx, ringCy - 10);
  ctx.fillStyle = textMuted;
  ctx.font = '700 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${data.caloriesConsumed} kcal`, ringCx, ringCy + 34);

  // Macro bars on the right
  const barX = pad + 348;
  const barW = W - pad * 2 - 390;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = textMuted;
  ctx.font = '700 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `CALORIE GOAL · ${data.caloriesConsumed} / ${data.caloriesTarget} KCAL`,
    barX,
    macroY + 58
  );

  const macroRows = [
    { label: 'Protein', val: data.proteinG, target: data.proteinTargetG, color: '#0071E3' },
    { label: 'Carbs', val: data.carbsG, target: data.carbsTargetG, color: '#34C759' },
    { label: 'Fat', val: data.fatG, target: data.fatTargetG, color: '#F59E0B' },
  ];

  macroRows.forEach((m, idx) => {
    const ry = macroY + 112 + idx * 106;
    const pct = Math.min(1, m.val / Math.max(1, m.target));

    ctx.fillStyle = textPrimary;
    ctx.font = '800 28px system-ui, -apple-system, sans-serif';
    ctx.fillText(m.label, barX, ry);

    ctx.textAlign = 'right';
    ctx.fillStyle = textMuted;
    ctx.font = '700 24px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${Math.round(m.val)}g / ${m.target}g`, barX + barW, ry);

    ctx.textAlign = 'left';
    drawRoundedRect(ctx, barX, ry + 18, barW, 20, 10);
    ctx.fillStyle = trackBg;
    ctx.fill();

    const fillW = Math.max(20, Math.round(barW * pct));
    if (m.val > 0) {
      drawRoundedRect(ctx, barX, ry + 18, fillW, 20, 10);
      ctx.fillStyle = m.color;
      ctx.fill();
    }
  });

  // Daily Goals Achieved 2x2 Grid
  const goalsY = 900;
  const tileW = (W - pad * 2 - 24) / 2;
  const tileH = 148;

  const calHit =
    data.caloriesConsumed >= data.caloriesTarget * 0.8 &&
    data.caloriesConsumed <= data.caloriesTarget * 1.1;
  const proHit = data.proteinG >= data.proteinTargetG * 0.85;
  const waterHit = data.waterMl >= data.waterTargetMl;
  const waterPct = Math.min(
    100,
    Math.round((data.waterMl / Math.max(1, data.waterTargetMl)) * 100)
  );

  const tiles = [
    {
      title: '🎯 Calorie Target',
      status: calHit ? 'Goal Achieved ✓' : `${calPct}% Completed`,
      highlight: calHit,
    },
    {
      title: '💪 Protein Intake',
      status: proHit
        ? `Goal Hit (${Math.round(data.proteinG)}g) ✓`
        : `${Math.round(data.proteinG)} / ${data.proteinTargetG}g`,
      highlight: proHit,
    },
    {
      title: '💧 Hydration',
      status: waterHit
        ? `Hydrated (${data.waterMl}ml) ✓`
        : `${waterPct}% (${data.waterMl}ml)`,
      highlight: waterHit,
    },
    {
      title: '🏋️ Weekly Discipline',
      status:
        data.weeklyWorkouts > 0
          ? `${data.weeklyWorkouts} Sessions Done ✓`
          : 'Ready to Train',
      highlight: data.weeklyWorkouts > 0,
    },
  ];

  tiles.forEach((t, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const tx = pad + col * (tileW + 24);
    const ty = goalsY + row * (tileH + 22);

    drawRoundedRect(ctx, tx, ty, tileW, tileH, 28);
    ctx.fillStyle = t.highlight
      ? dark
        ? 'rgba(52, 199, 89, 0.14)'
        : 'rgba(52, 199, 89, 0.12)'
      : cardBg;
    ctx.fill();
    ctx.strokeStyle = t.highlight ? 'rgba(52, 199, 89, 0.4)' : cardBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = textMuted;
    ctx.font = '700 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(t.title, tx + 28, ty + 54);

    ctx.fillStyle = t.highlight ? '#34C759' : textPrimary;
    ctx.font = '800 30px system-ui, -apple-system, sans-serif';
    ctx.fillText(t.status, tx + 28, ty + 106);
  });

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = textMuted;
  ctx.font = '700 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('Tracked with NiboGym · @nibogymbot · Train · Fuel · Track', W / 2, H - 54);

  return canvas.toDataURL('image/png');
}

export async function dataUrlToPngFile(dataUrl: string, filename: string): Promise<File> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return new File([blob], filename, { type: 'image/png' });
}
