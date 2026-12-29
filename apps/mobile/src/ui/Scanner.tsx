import { useRef, useState } from 'react';
import { Pressable } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { radius } from '@pos/design-tokens';
import { Camera } from 'lucide-react-native';
import { Button, Icon } from './kit';
import { Sheet } from './overlays';
import { useUi } from './theme';

/**
 * Tombol kamera 52×52 yang membuka sheet pemindai barcode. Satu pindaian memanggil onCode sekali,
 * walaupun kamera melaporkan kode yang sama berkali-kali sebelum sheet tertutup.
 */
export function ScanButton({
  onCode,
  onDenied,
  permissionPrompt,
  label,
  size = 52,
}: {
  onCode: (code: string) => void;
  onDenied: (message: string) => void;
  permissionPrompt: (open: boolean) => void;
  label?: string;
  size?: number;
}) {
  const { c, tr } = useUi();
  const [open, setOpen] = useState(false);
  const [permission, ask] = useCameraPermissions();
  const latch = useRef(false);
  const start = () => {
    latch.current = false;
    if (permission?.granted) {
      setOpen(true);
      return;
    }
    permissionPrompt(true);
    void ask()
      .then((p) => {
        if (p.granted) setOpen(true);
        else onDenied(tr('Izinkan kamera untuk memindai.', 'Allow the camera to scan.'));
      })
      .finally(() => {
        permissionPrompt(false);
      });
  };
  return (
    <>
      {label ? (
        <Button label={label} tone="secondary" icon={Camera} onPress={start} />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('Pindai dengan kamera', 'Scan with camera')}
          onPress={start}
          style={{
            width: size,
            height: size,
            borderRadius: radius.md,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: c['action.secondary'],
          }}
        >
          <Icon as={Camera} size={22} color="action.primary" />
        </Pressable>
      )}
      <Sheet
        open={open}
        onClose={() => {
          setOpen(false);
        }}
        title={tr('Pindai barcode', 'Scan barcode')}
      >
        {open && (
          <CameraView
            style={{ height: 320, borderRadius: radius.md }}
            onBarcodeScanned={({ data }) => {
              if (latch.current) return;
              latch.current = true;
              setOpen(false);
              onCode(data);
            }}
            barcodeScannerSettings={{
              barcodeTypes: ['code128', 'code39', 'ean13', 'ean8', 'upc_a', 'upc_e', 'itf14', 'qr'],
            }}
          />
        )}
      </Sheet>
    </>
  );
}
