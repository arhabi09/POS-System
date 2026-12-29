import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { ScanLine, Camera } from 'lucide-react';
import { Modal, Button, Field } from '@pos/ui-web';
import { retailBarcode } from '@pos/contracts';
import type { Translate } from './model';

function CameraPreview({ tr, read }: { tr: Translate; read: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [failed, fail] = useState(false);
  const callback = useRef(read);
  useEffect(() => {
    callback.current = read;
  }, [read]);
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    const stopped = () => disposed;
    let disposed = false,
      stream: MediaStream | undefined,
      timer: number | undefined;
    const stop = () => {
      disposed = true;
      window.clearInterval(timer);
      stream?.getTracks().forEach((t) => {
        t.stop();
      });
      el.srcObject = null;
    };
    async function start(player: HTMLVideoElement) {
      const { BrowserMultiFormatOneDReader } = await import('@zxing/browser');
      if (stopped()) return;
      const reader = new BrowserMultiFormatOneDReader();
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
        audio: false,
      });
      if (stopped()) {
        stream.getTracks().forEach((t) => {
          t.stop();
        });
        return;
      }
      player.srcObject = stream;
      await player.play();
      if (stopped()) return;
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw Error();
      timer = window.setInterval(() => {
        if (stopped() || !player.videoWidth) return;
        canvas.width = player.videoWidth;
        canvas.height = player.videoHeight;
        ctx.drawImage(player, 0, 0);
        let code;
        try {
          code = reader.decodeFromCanvas(canvas).getText();
        } catch {
          return;
        }
        stop();
        callback.current(code);
      }, 220);
    }
    void start(el).catch(() => {
      if (!stopped()) {
        stop();
        fail(true);
      }
    });
    return stop;
  }, []);
  if (failed)
    return (
      <p role="alert">
        {tr(
          'Kamera tidak tersedia. Gunakan HTTPS atau localhost, izinkan kamera, atau masukkan kode di bawah.',
          'Camera unavailable. Use HTTPS or localhost, allow camera access, or enter the code below.',
        )}
      </p>
    );
  return (
    <video
      muted
      playsInline
      ref={video}
      className="w-full rounded-lg bg-black"
      aria-label={tr('Kamera barcode', 'Barcode camera')}
    />
  );
}

export function Scan({
  tr,
  read,
  unit,
}: {
  tr: Translate;
  read: (code: string) => void;
  unit?: string;
}) {
  const [open, show] = useState(false),
    [camera, setCamera] = useState(false),
    [value, set] = useState(''),
    [invalid, fail] = useState(false);
  const input = useRef<HTMLDivElement>(null);
  const title = tr('Pindai barcode', 'Scan barcode') + (unit ? ' · ' + unit : '');
  const close = () => {
    show(false);
    setCamera(false);
    fail(false);
    set('');
  };
  const accept = (raw: string) => {
    const result = retailBarcode.safeParse(raw);
    if (!result.success) {
      fail(true);
      setCamera(false);
      return;
    }
    close();
    read(result.data);
  };
  useEffect(() => {
    if (open) input.current?.querySelector('input')?.focus();
  }, [open]);
  return (
    <>
      <Button
        type="button"
        icon={ScanLine}
        tone="secondary"
        onClick={() => {
          show(true);
        }}
      >
        {title}
      </Button>
      {open &&
        createPortal(
          <Modal open title={title} onClose={close}>
            {camera ? (
              <CameraPreview tr={tr} read={accept} />
            ) : (
              <Button
                type="button"
                icon={Camera}
                onClick={() => {
                  setCamera(true);
                }}
              >
                {tr('Buka kamera', 'Open camera')}
              </Button>
            )}
            <div ref={input}>
              <Field
                label={tr('Barcode kemasan', 'Package barcode')}
                placeholder={tr('Gunakan scanner atau ketik kode', 'Use a scanner or type a code')}
                value={value}
                onChange={(e) => {
                  set(e.target.value);
                  fail(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    accept(value);
                  }
                }}
              />
            </div>
            {invalid && (
              <p role="alert">
                {tr(
                  'Masukkan satu barcode, maksimal 80 karakter tanpa spasi atau koma.',
                  'Enter one barcode, up to 80 characters without spaces or commas.',
                )}
              </p>
            )}
            <Button
              type="button"
              disabled={!value.trim()}
              onClick={() => {
                accept(value);
              }}
            >
              {tr('Gunakan barcode', 'Use barcode')}
            </Button>
          </Modal>,
          document.body,
        )}
    </>
  );
}
