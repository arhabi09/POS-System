import { useEffect, useRef } from 'react';
import { Button } from '../ui/kit';

async function decode(source: CanvasImageSource, w: number, h: number) {
  const { default: read } = await import('jsqr');
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 2048 / Math.max(w, h));
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return read(data.data, data.width, data.height)?.data;
}

export async function scanFile(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    return await decode(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

export function Camera({ done }: { done: (payload?: string) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let live = true;
    let stream: MediaStream | undefined;
    const stop = () =>
      stream?.getTracks().forEach((t) => {
        t.stop();
      });
    async function start(player: HTMLVideoElement) {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      if (!live) {
        stop();
        return;
      }
      player.srcObject = stream;
      await player.play();
    }
    void start(video).catch(() => {
      if (live) done();
    });
    return () => {
      live = false;
      stop();
    };
  }, [done]);
  return (
    <div className="grid gap-2">
      <video ref={ref} muted playsInline className="max-h-60 w-full" />
      <Button
        type="button"
        onClick={() => {
          const v = ref.current;
          if (v?.videoWidth)
            void decode(v, v.videoWidth, v.videoHeight).then(done, () => {
              done();
            });
        }}
      >
        Pindai QRIS
      </Button>
    </div>
  );
}
