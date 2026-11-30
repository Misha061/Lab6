/**
 * Exports an interactive D3 SVG element to a high-DPI PNG file with an embedded
 * white canvas background and optional editorial header banner.
 */
export async function exportSvgToPng(
  svgElement: SVGSVGElement | null,
  filename: string,
  options?: {
    title?: string;
    subtitle?: string;
    scale?: number;
  }
): Promise<void> {
  if (!svgElement) return;

  const scale = options?.scale ?? 2;
  const bbox = svgElement.getBoundingClientRect();
  const baseWidth = Number(svgElement.getAttribute('width')) || bbox.width || 1100;
  const baseHeight = Number(svgElement.getAttribute('height')) || bbox.height || 580;

  const headerHeight = options?.title ? 64 : 0;
  const padding = 20;
  const totalWidth = baseWidth + padding * 2;
  const totalHeight = baseHeight + headerHeight + padding * 2;

  const cloned = svgElement.cloneNode(true) as SVGSVGElement;
  cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  cloned.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  cloned.setAttribute('width', String(baseWidth));
  cloned.setAttribute('height', String(baseHeight));
  if (!cloned.getAttribute('viewBox')) {
    cloned.setAttribute('viewBox', `0 0 ${baseWidth} ${baseHeight}`);
  }

  // Inline basic font-family styles so exported PNG renders clean typography
  const styleEl = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  styleEl.textContent = `
    text { font-family: "IBM Plex Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .mono-label { font-family: "JetBrains Mono", ui-monospace, monospace; }
  `;
  cloned.insertBefore(styleEl, cloned.firstChild);

  const serializer = new XMLSerializer();
  const svgString = serializer.serializeToString(cloned);
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = (err) => reject(err);
      image.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(totalWidth * scale);
    canvas.height = Math.round(totalHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(scale, scale);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, totalWidth, totalHeight);

    if (options?.title) {
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 18px "Manrope", "IBM Plex Sans", sans-serif';
      ctx.fillText(options.title, padding, padding + 20);

      if (options.subtitle) {
        ctx.fillStyle = '#475569';
        ctx.font = '400 12px "IBM Plex Sans", sans-serif';
        ctx.fillText(options.subtitle, padding, padding + 40);
      }

      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padding, padding + headerHeight - 10);
      ctx.lineTo(totalWidth - padding, padding + headerHeight - 10);
      ctx.stroke();
    }

    ctx.drawImage(img, padding, padding + headerHeight, baseWidth, baseHeight);

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((blob) => resolve(blob), 'image/png', 1.0)
    );
    if (!pngBlob) return;

    const downloadUrl = URL.createObjectURL(pngBlob);
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = filename.endsWith('.png') ? filename : `${filename}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(downloadUrl);
  } finally {
    URL.revokeObjectURL(url);
  }
}
