import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';

export function clinicSurface(kind: 'tile' | 'vinyl' | 'ceiling') {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d')!;
  const color = kind === 'tile' ? [188, 191, 184] : kind === 'vinyl' ? [201, 189, 168] : [231, 229, 219];
  const image = context.createImageData(256, 256);
  let value = 9137;
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
      const noise = (value / 4294967296 - .5) * (kind === 'ceiling' ? 24 : 12);
      const grain = kind === 'vinyl' ? Math.sin(x * .35 + Math.sin(y * .11)) * 3 : 0;
      const seam = kind === 'tile' && (x < 3 || y < 3) ? 26 : 0;
      const i = (y * 256 + x) * 4;
      for (let channel = 0; channel < 3; channel++) image.data[i + channel] = color[channel] + noise + grain - seam;
      image.data[i + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}
