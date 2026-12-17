import FloatingCart from "@/components/FloatingCart";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { CartProvider } from "@/context/CartContext";
import { ThemeProvider } from "@/theme/ThemeContext";
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from "@expo-google-fonts/inter";
import {
  Outfit_400Regular,
  Outfit_600SemiBold,
  Outfit_700Bold,
} from "@expo-google-fonts/outfit";
import { useFonts } from "expo-font";
import { Stack, usePathname, useRouter } from "expo-router";
import * as NativeSplash from "expo-splash-screen";
import { useEffect } from "react";

NativeSplash.preventAutoHideAsync();

function RootLayoutNav() {
  const { user, isRestoring } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (isRestoring) return;

    // The only public route is the root "/" (which contains the AuthFlow: Login, Signup, etc.)
    const isAuthRoute = pathname === "/";

    if (!user && !isAuthRoute) {
      // 1. If the user is NOT logged in, and trying to access the app, kick them to login
      router.replace("/");
    } else if (user && isAuthRoute) {
      // 2. If the user IS logged in, and on the login screen, push them to the tabs
      router.replace("/(tabs)/home");
    }
  }, [user, pathname, isRestoring]);

  return (
    <>
      <Stack screenOptions={{ headerShown: false }} />
      <FloatingCart />
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Outfit_400Regular,
    Outfit_600SemiBold,
    Outfit_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded) NativeSplash.hideAsync();
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  return (
    <ThemeProvider>
      <AuthProvider>
        <CartProvider>
          <RootLayoutNav />
        </CartProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
