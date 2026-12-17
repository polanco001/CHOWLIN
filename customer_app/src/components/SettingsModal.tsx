import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/lib/supabase";
import { api } from "@/services/api";
import { Theme, useTheme } from "@/theme/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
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

function normalisePhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits.startsWith("234")) return `0${digits.slice(3)}`;
  return digits;
}

export default function SettingsModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { theme } = useTheme();
  const { user, token, updateUser } = useAuth();
  const styles = createStyles(theme);

  const [name, setName] = useState(user?.name || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName(user?.name ?? "");
    setPhone(user?.phone ?? "");
  }, [visible, user?.name, user?.phone]);

  const handleSave = async () => {
    if (saving) return;

    if (!token || !user) {
      Alert.alert("Session expired", "Please sign in again.");
      return;
    }

    const cleanName = name.trim();
    if (cleanName.length < 2 || cleanName.length > 100) {
      Alert.alert(
        "Invalid name",
        "Enter your full name (2 to 100 characters).",
      );
      return;
    }

    const rawPhone = phone.trim();
    const cleanPhone = rawPhone ? normalisePhone(rawPhone) : "";

    if (rawPhone && !/^0[789][01]\d{8}$/.test(cleanPhone)) {
      Alert.alert(
        "Invalid phone number",
        "Enter a valid Nigerian phone number, e.g. 08012345678.",
      );
      return;
    }

    const payload: { full_name?: string; phone?: string } = {};

    if (cleanName !== (user.name ?? "").trim()) {
      payload.full_name = cleanName;
    }

    if (cleanPhone && cleanPhone !== (user.phone ?? "")) {
      payload.phone = cleanPhone;
    }

    if (Object.keys(payload).length === 0) {
      Alert.alert("No changes", "Your profile is already up to date.");
      onClose();
      return;
    }

    setSaving(true);

    try {
      const result = await api.updateProfile(payload, token);

      if (!result.success || !result.data?.user) {
        Alert.alert(
          "Could not save",
          result.message || "Please try again.",
        );
        return;
      }

      updateUser(result.data.user);
      Alert.alert("Saved", "Your profile has been updated.");
      onClose();
    } catch {
      Alert.alert(
        "Could not save",
        "Network error while updating your profile.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSendPasswordReset = async () => {
    if (!user?.email) {
      Alert.alert(
        "No email address",
        "Your account has no email address to send a reset link to.",
      );
      return;
    }

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(user.email);

      if (error) throw error;

      Alert.alert(
        "Check your email",
        `We sent a password reset link to ${user.email}.`,
      );
    } catch (err) {
      Alert.alert(
        "Could not send reset link",
        err instanceof Error ? err.message : "Please try again.",
      );
    }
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
          <Pressable style={styles.row} onPress={() => void handleSendPasswordReset()}>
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
