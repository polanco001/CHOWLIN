import { useTheme } from "@/theme/ThemeContext";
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
  image: string;
};

const SLIDES: Slide[] = [
  {
    id: "1",
    title: "Fast & Reliable Delivery",
    body: "Your favorite meals, delivered hot and fresh to your hostel doorstep.",
    image:
      "https://cdni.iconscout.com/illustration/premium/thumb/food-delivery-man-riding-scooter-3438539-2911433.png",
  },
  {
    id: "2",
    title: "Multiple Vendors",
    body: "Discover and order from different campus food vendors all in one app.",
    image:
      "https://cdni.iconscout.com/illustration/premium/thumb/online-food-ordering-3438541-2911435.png",
  },
  {
    id: "3",
    title: "Compare Prices",
    body: "Browse full menus, check prices and pick exactly what fits your budget.",
    image:
      "https://cdni.iconscout.com/illustration/premium/thumb/food-ordering-app-3438543-2911437.png",
  },
  {
    id: "4",
    title: "Make Better Choices",
    body: "Explore new vendors and dishes every week. Never eat the same thing twice.",
    image:
      "https://cdni.iconscout.com/illustration/premium/thumb/food-delivery-3438545-2911439.png",
  },
];

export default function OnboardingScreen({ onDone }: { onDone: () => void }) {
  const { theme } = useTheme();
  const [index, setIndex] = useState(0);
  const scrollRef = useRef<ScrollView>(null);

  const isLast = index === SLIDES.length - 1;

  const onMomentumScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / SCREEN_W);
    setIndex(i);
  };

  const goNext = () => {
    if (isLast) onDone();
    else {
      setIndex((i) => i + 1);
      scrollRef.current?.scrollTo({
        x: (index + 1) * SCREEN_W,
        animated: true,
      });
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      {/* TOP LOGO */}
      <View style={styles.topBar}>
        <Image
          source={require("@/assets/images/chowlin-icon.png")}
          style={styles.logo}
          resizeMode="contain"
        />
      </View>

      {/* SLIDER */}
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
            {/* ILLUSTRATION */}
            <View style={styles.imageContainer}>
              <Image
                source={{ uri: slide.image }}
                style={styles.image}
                resizeMode="contain"
              />
            </View>

            {/* TEXT CONTENT */}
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

      {/* FOOTER */}
      <View style={styles.footer}>
        {/* DOTS */}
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

        {/* BUTTON */}
        <Pressable
          style={[styles.button, { backgroundColor: CHOWLIN_GREEN }]}
          onPress={goNext}
        >
          <Text style={styles.buttonText}>
            {isLast ? "Get Started" : "Next"}
          </Text>
        </Pressable>

        {/* SKIP LINK */}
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
  image: {
    width: "90%",
    height: "90%",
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
    borderRadius: 28, // Pill shape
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
