export interface RasterizedSvgResult {
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
  svgSource: string;
}

export function serializeSvgElement(svgEl: SVGSVGElement): { source: string; width: number; height: number } {
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  if (!clone.getAttribute('xmlns')) {
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  }
  if (!clone.getAttribute('xmlns:xlink')) {
    clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  }

  const rect = svgEl.getBoundingClientRect();
  const vb = svgEl.viewBox?.baseVal;
  const width = Math.max(
    1,
    Math.round(rect.width || Number(svgEl.getAttribute('width')) || vb?.width || 400)
  );
  const height = Math.max(
    1,
    Math.round(rect.height || Number(svgEl.getAttribute('height')) || vb?.height || 260)
  );

  if (!clone.getAttribute('width')) clone.setAttribute('width', String(width));
  if (!clone.getAttribute('height')) clone.setAttribute('height', String(height));
  if (!clone.getAttribute('viewBox') && vb?.width && vb?.height) {
    clone.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.width} ${vb.height}`);
  }

  const serializer = new XMLSerializer();
  return { source: serializer.serializeToString(clone), width, height };
}

export async function rasterizeSvgToPng(
  svgEl: SVGSVGElement,
  scale = 2
): Promise<RasterizedSvgResult> {
  const { source, width, height } = serializeSvgElement(svgEl);
  const svgBlob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
  const objectUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('SVG rasterize load failed'));
      el.src = objectUrl;
    });

    const dpr = Math.min(Math.max(scale, 1), 3);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable for SVG rasterize');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png')
    );
    if (!pngBlob) {
      return { blob: svgBlob, mimeType: 'image/svg+xml', width, height, svgSource: source };
    }
    return {
      blob: pngBlob,
      mimeType: 'image/png',
      width: canvas.width,
      height: canvas.height,
      svgSource: source
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function captureCanvasToBlob(canvasEl: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    try {
      canvasEl.toBlob((blob) => {
        if (blob && blob.size > 0) resolve(blob);
        else reject(new Error('Canvas toBlob returned empty blob'));
      }, 'image/png');
    } catch (err) {
      reject(err);
    }
  });
}
