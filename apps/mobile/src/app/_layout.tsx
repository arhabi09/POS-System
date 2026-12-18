import { Slot } from 'expo-router';
import { useFonts } from 'expo-font';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';

export default function Layout() {
  const [ready, error] = useFonts({ Inter: Inter_400Regular, InterBold: Inter_700Bold });
  if (!ready && !error) return null;
  return <Slot />;
}
