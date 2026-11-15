import { useTheme } from "@/theme/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import {
    Platform,
    StyleSheet,
    Text,
    TouchableOpacity,
    View
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export function CustomTabBar({ state }: any) {
  const router = useRouter();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  const tabs = [
    {
      name: "index",
      label: "Home",
      activeIcon: "home",
      inactiveIcon: "home-outline",
    },
    {
      name: "explore",
      label: "Explore",
      activeIcon: "search",
      inactiveIcon: "search-outline",
    },
    {
      name: "cart",
      label: "Cart",
      activeIcon: "bag-handle",
      inactiveIcon: "bag-handle-outline",
    },
    {
      name: "orders",
      label: "Orders",
      activeIcon: "receipt",
      inactiveIcon: "receipt-outline",
    },
    {
      name: "more",
      label: "More",
      activeIcon: "ellipsis-horizontal-circle",
      inactiveIcon: "ellipsis-horizontal-circle-outline",
    },
  ];

  return (
    <View
      style={[
        styles.container,
        {
          paddingBottom: insets.bottom > 0 ? insets.bottom : 10,
          height: 70 + insets.bottom,
        },
      ]}
    >
      <View style={styles.tabBar}>
        {tabs.map((tab) => {
          const isFocused = state.routes[state.index]?.name === tab.name;

          const onPress = () => {
            if (!isFocused) {
              // Handle cart navigation separately since it's outside (tabs)
              if (tab.name === "cart") {
                router.navigate("/cart");
              } else {
                const routeName =
                  tab.name === "index" ? "/(tabs)" : `/(tabs)/${tab.name}`;
                router.navigate(routeName);
              }
            }
          };

          return (
            <TouchableOpacity
              key={tab.name}
              onPress={onPress}
              style={styles.tabItem}
              activeOpacity={0.8}
            >
              <Ionicons
                name={
                  isFocused
                    ? (tab.activeIcon as any)
                    : (tab.inactiveIcon as any)
                }
                size={24}
                color={isFocused ? theme.primary : "#9CA3AF"}
              />
              <Text
                style={[
                  styles.tabLabel,
                  { color: isFocused ? theme.primary : "#9CA3AF" },
                ]}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#F3F4F6",
    ...Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: -2 },
        shadowOpacity: 0.05,
        shadowRadius: 10,
      },
      android: { elevation: 8 },
    }),
  },
  tabBar: {
    flexDirection: "row",
    height: 60,
    alignItems: "center",
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  tabLabel: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    marginTop: 2,
  },
});
