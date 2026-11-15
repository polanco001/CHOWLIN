import { useAuth } from "@/context/AuthContext";
import { Theme, useTheme } from "@/theme/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function SettingsModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { theme } = useTheme();
  const { user, updateUser } = useAuth();
  const styles = createStyles(theme);

  const [name, setName] = useState(user?.name || "");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSave = () => {
    setSaving(true);
    setTimeout(() => {
      updateUser({ name });
      setSaving(false);
      Alert.alert("Success", "Profile updated successfully.");
      onClose();
    }, 800);
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container} edges={["top"]}>
        <View style={styles.header}>
          <Pressable onPress={onClose} style={styles.headerBtn}>
            <Ionicons name="close" size={24} color={theme.textDark} />
          </Pressable>
          <Text style={styles.headerTitle}>Settings</Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.sectionTitle}>Profile Information</Text>

          <Text style={styles.label}>Full Name</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Your name"
          />

          <Text style={styles.label}>Phone Number</Text>
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={setPhone}
            placeholder="e.g. 08012345678"
            keyboardType="phone-pad"
          />

          <Text style={styles.label}>Username</Text>
          <View
            style={[
              styles.input,
              { backgroundColor: "#F3F4F6", justifyContent: "center" },
            ]}
          >
            <Text style={{ color: theme.textGray }}>
              @{user?.username || "user"}
            </Text>
          </View>

          <Pressable
            style={styles.saveBtn}
            onPress={handleSave}
            disabled={saving}
          >
            <Text style={styles.saveBtnText}>
              {saving ? "Saving..." : "Save Changes"}
            </Text>
          </Pressable>

          <Text style={[styles.sectionTitle, { marginTop: 40 }]}>Security</Text>
          <Pressable
            style={styles.row}
            onPress={() =>
              Alert.alert("Coming Soon", "Password reset is not available yet.")
            }
          >
            <Ionicons
              name="lock-closed-outline"
              size={20}
              color={theme.textDark}
            />
            <Text style={styles.rowText}>Change Password</Text>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={theme.textLight}
            />
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function createStyles(t: Theme) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: t.background },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 14,
      height: 60,
    },
    headerBtn: {
      width: 40,
      height: 40,
      justifyContent: "center",
      alignItems: "center",
    },
    headerTitle: { fontSize: 18, fontWeight: "800", color: t.textDark },
    content: { padding: 24 },
    sectionTitle: {
      fontSize: 16,
      fontWeight: "800",
      color: t.textDark,
      marginBottom: 20,
    },
    label: {
      fontSize: 13,
      fontWeight: "600",
      color: t.textGray,
      marginBottom: 8,
    },
    input: {
      backgroundColor: t.card,
      borderRadius: 12,
      paddingHorizontal: 16,
      paddingVertical: 14,
      fontSize: 15,
      color: t.textDark,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 20,
    },
    saveBtn: {
      backgroundColor: t.primary,
      paddingVertical: 16,
      borderRadius: 12,
      alignItems: "center",
      marginTop: 10,
    },
    saveBtnText: { color: "#FFF", fontSize: 16, fontWeight: "800" },
    row: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: t.card,
      padding: 16,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: t.border,
    },
    rowText: {
      flex: 1,
      fontSize: 15,
      fontWeight: "600",
      color: t.textDark,
      marginLeft: 12,
    },
  });
}
