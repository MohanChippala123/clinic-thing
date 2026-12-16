import * as T from 'three';

export function detailTexture(kind: 'oak' | 'fabric' | 'monitor' | 'document') {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  if (kind === 'monitor') {
    ctx.fillStyle='#152b33'; ctx.fillRect(0,0,256,256);
    ctx.strokeStyle='#274552'; ctx.lineWidth=1;
    for(let p=16;p<256;p+=16){
      ctx.beginPath();ctx.moveTo(p,0);ctx.lineTo(p,256);ctx.stroke();
      ctx.beginPath();ctx.moveTo(0,p);ctx.lineTo(256,p);ctx.stroke();
    }
    ctx.strokeStyle='#6fdbb6';ctx.lineWidth=3;ctx.beginPath();
    const trace=[0,0,0,-7,8,-37,24,-10,0,0,0,0];
    for(let x=0;x<=256;x+=4)ctx.lineTo(x,128+trace[(x/4)%trace.length]);
    ctx.stroke();
    ctx.fillStyle='#d4eeeb';ctx.font='bold 16px sans-serif';ctx.fillText('TRAINING DISPLAY',15,34);
    ctx.fillStyle='#83b8bd';ctx.font='12px sans-serif';ctx.fillText('DEMONSTRATION EQUIPMENT',15,225);
  } else if (kind === 'document') {
    ctx.fillStyle='#f8f6ed';ctx.fillRect(0,0,256,256);
    ctx.fillStyle='#245557';ctx.font='bold 20px sans-serif';ctx.fillText('VISIT WORKSHEET',16,35);
    ctx.fillStyle='#a7b9b7';ctx.fillRect(16,51,222,3);
    for(let i=0;i<9;i++){ctx.fillRect(16,76+i*17,174+(i%3)*17,2);}
  } else {
    const pixels=ctx.createImageData(256,256);
    let seed=563;
    for(let y=0;y<256;y++)for(let x=0;x<256;x++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const noise=(seed/4294967296-.5)*14;
      const grain=kind==='oak'
        ? Math.sin(y*.33 + Math.sin(x*.044)*1.8)*10 + Math.sin(y*.117+x*.012)*7
        : ((x%4===0?4:0)+(y%4===0?3:0))*2;
      const i=(y*256+x)*4;
      pixels.data[i]=kind==='oak'?172+grain+noise:109+grain+noise;
      pixels.data[i+1]=kind==='oak'?125+grain+noise:140+grain+noise;
      pixels.data[i+2]=kind==='oak'?82+grain+noise:133+grain+noise;
      pixels.data[i+3]=255;
    }
    ctx.putImageData(pixels,0,0);
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}
