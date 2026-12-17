import { useTheme } from "@/theme/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import type { ElementRef } from "react";
import { useRef, useState } from "react";
import {
  Dimensions,
  Image,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const { width: SCREEN_W } = Dimensions.get("window");

// Your exact Chowlin Green
const CHOWLIN_GREEN = "#0C513F";

type Slide = {
  id: string;
  title: string;
  body: string;
  icon: keyof typeof Ionicons.glyphMap;
};

const SLIDES: Slide[] = [
  {
    id: "1",
    title: "Fast & Reliable Delivery",
    body: "Your favorite meals, delivered hot and fresh to your hostel doorstep.",
    icon: "bicycle",
  },
  {
    id: "2",
    title: "Multiple Vendors",
    body: "Discover and order from different campus food vendors all in one app.",
    icon: "storefront",
  },
  {
    id: "3",
    title: "Compare Prices",
    body: "Browse full menus, check prices and pick exactly what fits your budget.",
    icon: "pricetags",
  },
  {
    id: "4",
    title: "Make Better Choices",
    body: "Explore new vendors and dishes every week. Never eat the same thing twice.",
    icon: "restaurant",
  },
];

export default function OnboardingScreen({ onDone }: { onDone: () => void }) {
  const { theme } = useTheme();
  const [index, setIndex] = useState(0);

  const scrollRef = useRef<ElementRef<typeof ScrollView>>(null);

  const isLast = index === SLIDES.length - 1;

  const onMomentumScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / SCREEN_W);
    setIndex(i);
  };

  const goNext = () => {
    if (isLast) {
      onDone();
    } else {
      setIndex((i) => i + 1);

      scrollRef.current?.scrollTo({
        x: (index + 1) * SCREEN_W,
        animated: true,
      });
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <View style={styles.topBar}>
        <Image
          source={require("@/assets/images/chowlin-icon.png")}
          style={styles.logo}
          resizeMode="contain"
        />
      </View>

      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onMomentumScrollEnd}
        decelerationRate="fast"
        snapToInterval={SCREEN_W}
        style={{ flex: 1 }}
      >
        {SLIDES.map((slide) => (
          <View key={slide.id} style={[styles.slide, { width: SCREEN_W }]}>
            <View style={styles.imageContainer}>
              <View style={styles.illustration}>
                <Ionicons name={slide.icon} size={104} color={CHOWLIN_GREEN} />
              </View>
            </View>

            <View style={styles.content}>
              <Text style={[styles.title, { color: theme.textDark }]}>
                {slide.title}
              </Text>

              <Text style={[styles.body, { color: theme.textGray }]}>
                {slide.body}
              </Text>
            </View>
          </View>
        ))}
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.dotsRow}>
          {SLIDES.map((_, i) => (
            <View
              key={i}
              style={[
                styles.dot,
                {
                  width: i === index ? 20 : 6,
                  backgroundColor: i === index ? CHOWLIN_GREEN : "#E0E1E6",
                },
              ]}
            />
          ))}
        </View>

        <Pressable
          style={[styles.button, { backgroundColor: CHOWLIN_GREEN }]}
          onPress={goNext}
        >
          <Text style={styles.buttonText}>
            {isLast ? "Get Started" : "Next"}
          </Text>
        </Pressable>

        <Pressable onPress={onDone} hitSlop={12} style={styles.skipWrap}>
          <Text style={[styles.skipText, { color: theme.textGray }]}>Skip</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  topBar: {
    width: "100%",
    alignItems: "center",
    paddingTop: 10,
    paddingBottom: 10,
  },
  logo: {
    width: 120,
    height: 40,
  },
  slide: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 24,
  },
  imageContainer: {
    flex: 1,
    width: "100%",
    justifyContent: "center",
    alignItems: "center",
    paddingTop: 10,
  },
  illustration: {
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: CHOWLIN_GREEN + "14",
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    width: "100%",
    alignItems: "center",
    paddingBottom: 40,
  },
  title: {
    fontSize: 26,
    fontWeight: "800",
    textAlign: "center",
    marginBottom: 12,
    letterSpacing: -0.5,
  },
  body: {
    fontSize: 15,
    textAlign: "center",
    lineHeight: 22,
    paddingHorizontal: 10,
  },
  footer: {
    paddingHorizontal: 24,
    paddingBottom: 20,
    alignItems: "center",
  },
  dotsRow: {
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
    marginBottom: 32,
  },
  dot: {
    height: 6,
    borderRadius: 3,
  },
  button: {
    width: "100%",
    height: 56,
    borderRadius: 28,
    justifyContent: "center",
    alignItems: "center",
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
  skipWrap: {
    marginTop: 20,
    padding: 10,
  },
  skipText: {
    fontSize: 14,
    fontWeight: "600",
  },
});
