import ChowlinLogo from "@/components/ChowlinLogo";
import { useEffect, useRef } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";

const LOGO_GREEN = "#0C513F";
const WHITE = "#FFFFFF";

export default function SplashScreen({ onDone }: { onDone: () => void }) {
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // 1. Fade the logo and text in smoothly
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 800,
      useNativeDriver: true,
    }).start();

    // 2. Wait 2.5 seconds, then move to the next screen
    const timer = setTimeout(() => {
      onDone();
    }, 2500);

    return () => clearTimeout(timer);
  }, [fadeAnim, onDone]);

  return (
    <View style={styles.center}>
      <Animated.View style={[styles.content, { opacity: fadeAnim }]}>
        {/* The Logo */}
        <ChowlinLogo width={170} running={false} still color={LOGO_GREEN} />

        {/* The App Name */}
        <Text style={styles.title}>Chowlin</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: WHITE,
  },
  content: {
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 36,
    fontWeight: "800",
    color: LOGO_GREEN,
    marginTop: 24,
    letterSpacing: -1, // Tight, modern spacing
    // If you have custom fonts loaded (like Outfit_700Bold), you can add fontFamily here
  },
});
