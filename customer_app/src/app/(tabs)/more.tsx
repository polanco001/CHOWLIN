import AddressManagerModal from "@/components/AddressManagerModal";
import HelpSupportModal from "@/components/HelpSupportModal";
import SettingsModal from "@/components/SettingsModal";
import { useAuth } from "@/context/AuthContext";
import { Theme, useTheme } from "@/theme/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function MoreScreen() {
  const { theme } = useTheme();
  const { user, logout } = useAuth();
  const router = useRouter();
  const styles = createStyles(theme);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [addressesOpen, setAddressesOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const handleLogout = () => {
    Alert.alert("Log out", "Are you sure?", [
      {
        text: "Cancel",
        style: "cancel",
      },
      {
        text: "Log out",
        style: "destructive",
        onPress: async () => {
          await logout();
          router.replace("/");
        },
      },
    ]);
  };

  const menuItems = [
    {
      icon: "wallet-outline",
      label: "Chowlin Credit",
      desc: "Manage your wallet",
      onPress: () => router.navigate("/wallet"),
    },
    {
      icon: "person-outline",
      label: "Account Settings",
      desc: "Edit profile",
      onPress: () => setSettingsOpen(true),
    },
    {
      icon: "location-outline",
      label: "Saved Addresses",
      desc: "Manage locations",
      onPress: () => setAddressesOpen(true),
    },
    {
      icon: "chatbubbles-outline",
      label: "Help & Support",
      desc: "FAQs and contact",
      onPress: () => setHelpOpen(true),
    },
  ];

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.title}>More</Text>
      </View>

      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{user?.name?.charAt(0) || "?"}</Text>
        </View>

        <View style={{ flex: 1 }}>
          <Text style={styles.profileName}>{user?.name || "User"}</Text>

          <Text style={styles.profileMeta}>
            @{user?.username || "username"}
          </Text>
        </View>
      </View>

      <View style={styles.menuList}>
        {menuItems.map((item, index) => (
          <Pressable key={index} style={styles.menuRow} onPress={item.onPress}>
            <View style={styles.menuIconWrap}>
              <Ionicons
                name={item.icon as any}
                size={22}
                color={theme.primary}
              />
            </View>

            <View style={{ flex: 1 }}>
              <Text style={styles.menuLabel}>{item.label}</Text>

              <Text style={styles.menuDesc}>{item.desc}</Text>
            </View>

            <Ionicons
              name="chevron-forward"
              size={18}
              color={theme.textLight}
            />
          </Pressable>
        ))}

        <Pressable
          style={[styles.menuRow, { marginTop: 20 }]}
          onPress={handleLogout}
        >
          <View style={[styles.menuIconWrap, { backgroundColor: "#FEE2E2" }]}>
            <Ionicons name="log-out-outline" size={22} color="#DC2626" />
          </View>

          <View style={{ flex: 1 }}>
            <Text style={[styles.menuLabel, { color: "#DC2626" }]}>
              Log Out
            </Text>
          </View>
        </Pressable>
      </View>

      <SettingsModal
        visible={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />

      <AddressManagerModal
        visible={addressesOpen}
        onClose={() => setAddressesOpen(false)}
      />

      <HelpSupportModal visible={helpOpen} onClose={() => setHelpOpen(false)} />
    </SafeAreaView>
  );
}

function createStyles(t: Theme) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: t.background,
    },
    header: {
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 20,
    },
    title: {
      fontSize: 32,
      fontWeight: "800",
      color: t.textDark,
      letterSpacing: -1,
    },
    profileCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 16,
      backgroundColor: t.card,
      marginHorizontal: 20,
      padding: 20,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 24,
    },
    avatar: {
      width: 60,
      height: 60,
      borderRadius: 30,
      backgroundColor: t.primary,
      justifyContent: "center",
      alignItems: "center",
    },
    avatarText: {
      fontSize: 24,
      fontWeight: "800",
      color: "#FFF",
    },
    profileName: {
      fontSize: 18,
      fontWeight: "800",
      color: t.textDark,
      marginBottom: 4,
    },
    profileMeta: {
      fontSize: 14,
      color: t.textGray,
    },
    menuList: {
      paddingHorizontal: 20,
    },
    menuRow: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: t.card,
      padding: 16,
      borderRadius: 16,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: t.border,
    },
    menuIconWrap: {
      width: 44,
      height: 44,
      borderRadius: 12,
      backgroundColor: t.primary + "10",
      justifyContent: "center",
      alignItems: "center",
      marginRight: 16,
    },
    menuLabel: {
      fontSize: 16,
      fontWeight: "700",
      color: t.textDark,
      marginBottom: 4,
    },
    menuDesc: {
      fontSize: 12,
      color: t.textGray,
    },
  });
}
