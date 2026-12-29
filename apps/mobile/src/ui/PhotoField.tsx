import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { radius } from '@pos/design-tokens';
import { Camera, Check } from 'lucide-react-native';
import { Button, Icon, Message, T } from './kit';
import { Sheet } from './overlays';
import { useUi } from './theme';
import { uploadPhoto } from '../upload';

/** Baris "Foto faktur": ambil foto, unggah saat itu juga, lalu simpan ID berkasnya. */
export function PhotoField({
  label,
  file,
  onFile,
  token,
  device,
  permissionPrompt,
}: {
  label: string;
  file: string;
  onFile: (id: string) => void;
  token: string;
  device: string;
  permissionPrompt: (open: boolean) => void;
}) {
  const { c, tr } = useUi();
  const [permission, ask] = useCameraPermissions();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const camera = useRef<CameraView>(null);
  const start = () => {
    fail('');
    if (permission?.granted) {
      setOpen(true);
      return;
    }
    permissionPrompt(true);
    void ask()
      .then((p) => {
        if (p.granted) setOpen(true);
        else fail(tr('Izinkan kamera untuk mengambil foto.', 'Allow the camera to take a photo.'));
      })
      .finally(() => {
        permissionPrompt(false);
      });
  };
  const take = async () => {
    setBusy(true);
    fail('');
    try {
      const photo = await camera.current?.takePictureAsync({ quality: 0.5 });
      if (!photo) throw new Error('camera');
      onFile(await uploadPhoto(photo.uri, token, device));
      setOpen(false);
    } catch {
      fail(tr('Foto belum terunggah. Coba lagi.', 'Photo not uploaded. Try again.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 6 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={file ? `${label}, ${tr('terlampir', 'attached')}` : label}
        onPress={start}
        style={{
          minHeight: 52,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingHorizontal: 12,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: c['border.default'],
          backgroundColor: c['bg.surface'],
        }}
      >
        <Icon as={file ? Check : Camera} size={20} color="action.primary" />
        <T size={14} weight={600} style={{ flex: 1 }}>
          {label}
        </T>
        <T size={12} color="text.secondary">
          {file ? tr('Terlampir · ganti', 'Attached · replace') : tr('Opsional', 'Optional')}
        </T>
      </Pressable>
      {!open && <Message danger text={error} />}
      <Sheet
        open={open}
        onClose={() => {
          if (!busy) setOpen(false);
        }}
        title={label}
      >
        {open && (
          <>
            <CameraView ref={camera} style={{ height: 380, borderRadius: radius.md }} />
            <Message danger text={error} />
            <Button
              label={tr('Ambil foto', 'Take photo')}
              icon={Camera}
              busy={busy}
              onPress={() => {
                void take();
              }}
            />
          </>
        )}
      </Sheet>
    </View>
  );
}
