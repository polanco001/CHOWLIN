import { useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";
import { Theme, useTheme } from "@/theme/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import * as Crypto from "expo-crypto";
import { useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

interface Props {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
  currentBalanceKobo: number | null;
}

const normalizeUsername = (value: string) =>
  value.replace(/^@/, "").trim().toLowerCase();

const MAX_TRANSFER_NAIRA = 500_000;

export default function TransferModal({
  visible,
  onClose,
  onSuccess,
  currentBalanceKobo,
}: Props) {
  const { theme } = useTheme();
  const { token } = useAuth();
  const styles = createStyles(theme);

  const [username, setUsername] = useState("");
  const [amount, setAmount] = useState("");
  const [loading, setLoading] = useState(false);

  // One key identifies one transfer. It is reused on every retry of the
  // same transfer, so the server can never send the same money twice.
  // It is replaced only when the recipient or amount changes, or after
  // the transfer succeeds.
  const idempotencyKey = useRef<string | null>(null);
  const submitting = useRef(false);

  const getKey = () => {
    if (!idempotencyKey.current) {
      idempotencyKey.current = Crypto.randomUUID();
    }

    return idempotencyKey.current;
  };

  const resetKey = () => {
    idempotencyKey.current = null;
  };

  const numericAmount = Number(amount);
  const balanceInNaira =
    currentBalanceKobo === null ? null : currentBalanceKobo / 100;

  // Real bank logic: Is the amount valid and within the balance?
  const hasInsufficientFunds =
    balanceInNaira !== null &&
    !isNaN(numericAmount) &&
    numericAmount > balanceInNaira;

  const exceedsMax =
    !isNaN(numericAmount) && numericAmount > MAX_TRANSFER_NAIRA;

  const invalidAmount = hasInsufficientFunds || exceedsMax;

  const handleUsernameChange = (text: string) => {
    if (normalizeUsername(text) !== normalizeUsername(username)) {
      resetKey();
    }

    setUsername(text);
  };

  const handleAmountChange = (text: string) => {
    const cleaned = text.replace(/[^0-9]/g, ""); // Only allow numbers

    if (cleaned !== amount) {
      resetKey();
    }

    setAmount(cleaned);
  };

  const handleTransfer = async () => {
    if (!token || submitting.current) return;

    const cleanUsername = username.replace(/^@/, "").trim();

    if (!cleanUsername) return Alert.alert("Error", "Enter a username.");
    if (isNaN(numericAmount) || numericAmount <= 0)
      return Alert.alert("Error", "Enter a valid amount.");
    if (exceedsMax)
      return Alert.alert(
        "Amount too high",
        "You can send at most ₦500,000 per transfer.",
      );
    if (hasInsufficientFunds)
      return Alert.alert(
        "Insufficient Funds",
        "You cannot send more than your current balance.",
      );

    const key = getKey();

    submitting.current = true;
    setLoading(true);

    const res = await api.transferMoney(
      token,
      cleanUsername,
      numericAmount,
      key,
    );

    submitting.current = false;
    setLoading(false);

    if (res.success) {
      Alert.alert("Success", res.message);
      setUsername("");
      setAmount("");
      resetKey();
      onSuccess();
      onClose();
    } else {
      const connectionProblem = res.message
        .toLowerCase()
        .startsWith("network error");

      Alert.alert(
        "Transfer Failed",
        connectionProblem
          ? `${res.message}\n\nWe could not confirm whether your transfer went through. Check your transaction history first. If you tap Send Credit again with the same details, the transfer will not be sent twice.`
          : res.message,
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
          <Text style={styles.headerTitle}>Send Credit</Text>
          <View style={{ width: 40 }} />
        </View>

        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.content}>
            <View style={styles.iconWrap}>
              <Ionicons name="paper-plane" size={32} color={theme.primary} />
            </View>

            <Text style={styles.title}>Send to a Friend</Text>
            <Text style={styles.subtitle}>
              Enter their Chowlin username to send credit instantly.
            </Text>

            <View style={styles.field}>
              <Text style={styles.label}>Username</Text>
              <View style={styles.inputRow}>
                <Text style={styles.at}>@</Text>
                <TextInput
                  style={styles.input}
                  placeholder="johndoe"
                  placeholderTextColor={theme.textLight}
                  value={username}
                  onChangeText={handleUsernameChange}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
            </View>

            <View style={styles.field}>
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  marginBottom: 8,
                }}
              >
                <Text style={styles.label}>Amount (₦)</Text>
                <Text style={[styles.label, { color: theme.textLight }]}>
                  Available:{" "}
                  {balanceInNaira === null
                    ? "—"
                    : `₦${balanceInNaira.toLocaleString()}`}
                </Text>
              </View>
              <TextInput
                style={[
                  styles.inputPlain,
                  invalidAmount && { borderColor: "#DC2626" },
                ]}
                placeholder="e.g. 1000"
                placeholderTextColor={theme.textLight}
                value={amount}
                onChangeText={handleAmountChange}
                keyboardType="numeric"
              />
              {invalidAmount && (
                <Text style={styles.errorText}>
                  {exceedsMax
                    ? "Maximum single transfer is ₦500,000."
                    : "Amount exceeds your available balance."}
                </Text>
              )}
            </View>

            <Pressable
              style={[
                styles.button,
                (loading || invalidAmount) && { opacity: 0.5 },
              ]}
              onPress={handleTransfer}
              disabled={loading || invalidAmount}
            >
              {loading ? (
                <ActivityIndicator color="#FFF" />
              ) : (
                <Text style={styles.buttonText}>Send Credit</Text>
              )}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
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
    content: { padding: 24, alignItems: "center" },
    iconWrap: {
      width: 80,
      height: 80,
      borderRadius: 40,
      backgroundColor: t.primary + "12",
      justifyContent: "center",
      alignItems: "center",
      marginBottom: 20,
    },
    title: {
      fontSize: 24,
      fontWeight: "800",
      color: t.textDark,
      marginBottom: 8,
    },
    subtitle: {
      fontSize: 14,
      color: t.textGray,
      textAlign: "center",
      marginBottom: 32,
      lineHeight: 20,
    },
    field: { width: "100%", marginBottom: 20 },
    label: { fontSize: 13, fontWeight: "600", color: t.textGray },
    inputRow: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: t.card,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: t.border,
      paddingHorizontal: 16,
    },
    at: { fontSize: 18, fontWeight: "800", color: t.textGray, marginRight: 6 },
    input: { flex: 1, paddingVertical: 14, fontSize: 16, color: t.textDark },
    inputPlain: {
      backgroundColor: t.card,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: t.border,
      paddingHorizontal: 16,
      paddingVertical: 14,
      fontSize: 18,
      fontWeight: "700",
      color: t.textDark,
    },
    errorText: {
      color: "#DC2626",
      fontSize: 12,
      marginTop: 6,
      fontWeight: "600",
    },
    button: {
      width: "100%",
      height: 56,
      backgroundColor: t.primary,
      borderRadius: 16,
      justifyContent: "center",
      alignItems: "center",
      marginTop: 20,
    },
    buttonText: { color: "#FFF", fontSize: 16, fontWeight: "800" },
  });
}
