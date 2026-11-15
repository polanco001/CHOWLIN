import { useCart } from "@/context/CartContext";
import { useTheme } from "@/theme/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { usePathname, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
    Animated,
    Dimensions,
    PanResponder,
    Platform,
    Pressable,
    StyleSheet,
    Text,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const POS_KEY = "@chowlin_floating_cart_pos_v3";
const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get("window");

const BTN_W = 140;
const BTN_H = 56;
const EDGE_PAD = 12;

export default function FloatingCart() {
  const { theme } = useTheme();
  const { cart } = useCart();
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();

  const [ready, setReady] = useState(false);

  const initialX = SCREEN_W - BTN_W - EDGE_PAD;
  const initialY = SCREEN_H * 0.55;

  const pan = useRef(
    new Animated.ValueXY({ x: initialX, y: initialY }),
  ).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.6)).current;
  const pulse = useRef(new Animated.Value(1)).current;

  const dragging = useRef(false);
  const lastTap = useRef(0);
  const prevItems = useRef(0);

  const validCart = useMemo(
    () =>
      (cart ?? []).filter(
        (item) =>
          item &&
          typeof item.id === "string" &&
          typeof item.vendorId === "string",
      ),
    [cart],
  );

  const hasItems = validCart.length > 0;
  const totalItems = useMemo(
    () => validCart.reduce((sum, item) => sum + item.quantity, 0),
    [validCart],
  );
  const subtotal = useMemo(
    () => validCart.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [validCart],
  );

  const onCartScreen = pathname === "/cart" || pathname?.startsWith("/cart/");
  const hidden = !hasItems || onCartScreen;

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(POS_KEY);
        if (raw) {
          const { x, y } = JSON.parse(raw);
          pan.setValue({ x, y });
        }
      } catch {}
      setReady(true);
    })();
  }, [pan]);

  useEffect(() => {
    if (hidden || !ready) return;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(POS_KEY);
        if (raw) {
          const { x, y } = JSON.parse(raw);
          pan.setValue({ x, y });
        }
      } catch {}
    })();
  }, [hidden, ready, pan]);

  useEffect(() => {
    if (!ready) return;
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: hidden ? 0 : 1,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: hidden ? 0.6 : 1,
        friction: 5,
        tension: 120,
        useNativeDriver: true,
      }),
    ]).start();
  }, [hidden, ready, opacity, scale]);

  useEffect(() => {
    if (totalItems > prevItems.current && totalItems > 0) {
      pulse.setValue(1);
      Animated.sequence([
        Animated.spring(pulse, {
          toValue: 1.18,
          friction: 3,
          tension: 200,
          useNativeDriver: true,
        }),
        Animated.spring(pulse, {
          toValue: 1,
          friction: 4,
          tension: 120,
          useNativeDriver: true,
        }),
      ]).start();
    }
    prevItems.current = totalItems;
  }, [totalItems, pulse]);

  const panResponder = useRef(
    PanResponder.create({
      // FIX: Do NOT capture the tap. Let the Pressable handle taps.
      onStartShouldSetPanResponder: () => false,
      // FIX: Only capture if the user moves their finger (dragging)
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dx) > 5 || Math.abs(g.dy) > 5,

      onPanResponderGrant: () => {
        dragging.current = false;
        pan.setOffset({ x: (pan.x as any)._value, y: (pan.y as any)._value });
        pan.setValue({ x: 0, y: 0 });
      },

      onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], {
        useNativeDriver: false,
      }),

      onPanResponderRelease: (_, g) => {
        // If it was just a tiny movement, treat it as a tap and don't snap
        if (Math.abs(g.dx) <= 5 && Math.abs(g.dy) <= 5) {
          pan.flattenOffset();
          return;
        }

        dragging.current = true;
        pan.flattenOffset();

        const curX = (pan.x as any)._value;
        const curY = (pan.y as any)._value;

        const centerX = curX + BTN_W / 2;
        const snapX =
          centerX < SCREEN_W / 2 ? EDGE_PAD : SCREEN_W - BTN_W - EDGE_PAD;

        const clampedY = Math.max(
          insets.top + 70,
          Math.min(SCREEN_H - BTN_H - 120, curY),
        );

        Animated.spring(pan, {
          toValue: { x: snapX, y: clampedY },
          useNativeDriver: true,
          friction: 6,
          tension: 80,
        }).start();

        AsyncStorage.setItem(
          POS_KEY,
          JSON.stringify({ x: snapX, y: clampedY }),
        ).catch(() => {});
      },
    }),
  ).current;

  const handlePress = () => {
    if (dragging.current) {
      dragging.current = false;
      return;
    }
    const now = Date.now();
    if (now - lastTap.current < 300) return;
    lastTap.current = now;
    router.navigate("/cart");
  };

  if (!ready) return null;

  return (
    <Animated.View
      pointerEvents={hidden ? "none" : "auto"}
      style={[
        styles.wrap,
        {
          opacity,
          transform: [
            { translateX: pan.x },
            { translateY: pan.y },
            { scale: Animated.multiply(scale, pulse) },
          ],
        },
      ]}
      {...panResponder.panHandlers}
    >
      <Pressable onPress={handlePress}>
        <View
          style={[
            styles.pill,
            { backgroundColor: theme.primary },
            Platform.select({
              ios: {
                shadowColor: theme.primary,
                shadowOffset: { width: 0, height: 8 },
                shadowOpacity: 0.4,
                shadowRadius: 16,
              },
              android: { elevation: 12 },
            }),
          ]}
        >
          <View style={styles.iconWrap}>
            <Ionicons name="bag-handle" size={19} color="#FFFFFF" />
            <View style={styles.badge}>
              <Text style={styles.badgeText}>
                {totalItems > 99 ? "99+" : totalItems}
              </Text>
            </View>
          </View>

          <View style={styles.infoCol}>
            <Text style={styles.price} numberOfLines={1}>
              ₦{subtotal.toLocaleString()}
            </Text>
            <Text style={styles.hint} numberOfLines={1}>
              View cart
            </Text>
          </View>

          <Ionicons
            name="chevron-forward"
            size={15}
            color="rgba(255,255,255,0.8)"
          />
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 0,
    top: 0,
    width: BTN_W,
    height: BTN_H,
    zIndex: 9999,
  },
  pill: {
    width: BTN_W,
    height: BTN_H,
    borderRadius: 999,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 9,
    gap: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.2)",
    justifyContent: "center",
    alignItems: "center",
  },
  badge: {
    position: "absolute",
    top: -5,
    right: -5,
    minWidth: 19,
    height: 19,
    borderRadius: 10,
    backgroundColor: "#F5C518",
    paddingHorizontal: 4,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  badgeText: {
    fontSize: 10,
    color: "#0F1A17",
    fontFamily: "Inter_600SemiBold",
  },
  infoCol: { flex: 1, justifyContent: "center" },
  price: {
    color: "#FFFFFF",
    fontSize: 14,
    letterSpacing: -0.2,
    fontFamily: "Outfit_700Bold",
  },
  hint: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 10,
    marginTop: 1,
    fontFamily: "Inter_600SemiBold",
  },
});
