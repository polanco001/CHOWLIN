import SplashScreen from "@/components/SplashScreen";
import {
  BricolageGrotesque_800ExtraBold,
  useFonts,
} from "@expo-google-fonts/bricolage-grotesque";
import { Stack } from "expo-router";
import * as NativeSplash from "expo-splash-screen";
import { useEffect, useState } from "react";

NativeSplash.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded] = useFonts({ BricolageGrotesque_800ExtraBold });
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    if (fontsLoaded) {
      NativeSplash.hideAsync();
    }
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  if (!splashDone) {
    return <SplashScreen onDone={() => setSplashDone(true)} />;
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}
