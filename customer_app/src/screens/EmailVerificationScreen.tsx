import { supabase } from "@/lib/supabase";
import { Theme, useTheme } from "@/theme/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import {
    ActivityIndicator,
    Image,
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

interface Props {
  email: string;
  onVerified: () => void | Promise<void>;
  onCancel: () => void;
}

export default function EmailVerificationScreen({
  email,
  onVerified,
  onCancel,
}: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [resendIn, setResendIn] = useState(60);
  const [error, setError] = useState("");

  const inputRef = useRef<TextInput>(null);
  const verifyLockRef = useRef(false);

  // Countdown timer for Resend
  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => {
      setResendIn((remaining) => Math.max(0, remaining - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  async function handleVerify(value: string) {
    const submittedCode = value.replace(/\D/g, "").slice(0, 6);

    if (submittedCode.length !== 6 || verifyLockRef.current) return;

    verifyLockRef.current = true;
    setVerifying(true);
    setError("");

    try {
      // SECURE SUPABASE OTP VERIFICATION
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        email: email.trim().toLowerCase(),
        token: submittedCode,
        type: "signup",
      });

      if (verifyError) {
        setError(verifyError.message);
        setCode("");
        verifyLockRef.current = false;
        inputRef.current?.focus();
        return;
      }

      // Success! The user is now securely logged in.
      await onVerified();
    } catch (err: any) {
      setError(err.message || "Could not complete verification.");
      setCode("");
      verifyLockRef.current = false;
      inputRef.current?.focus();
    } finally {
      setVerifying(false);
    }
  }

  async function handleResend() {
    if (resendIn > 0 || verifying) return;
    setError("");
    setResendIn(60);

    try {
      const { error: resendError } = await supabase.auth.resend({
        type: "signup",
        email: email.trim().toLowerCase(),
      });
      if (resendError) setError(resendError.message);
    } catch {
      setError("Could not resend the code.");
    }
  }

  const canResend = resendIn === 0 && !verifying;
  const isVerifyingCode = verifying || code.length === 6;

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable
          onPress={onCancel}
          style={styles.circleBtn}
          hitSlop={8}
          disabled={verifying}
        >
          <Ionicons name="arrow-back" size={20} color={theme.textDark} />
        </Pressable>
        <Text style={styles.headerTitle}>Verify email</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.body}>
        <Image
          source={require("@/assets/images/chowlin-icon.png")}
          style={styles.brandIcon}
          resizeMode="contain"
        />

        <View style={styles.iconHalo}>
          <View style={styles.iconCircle}>
            <Ionicons
              name="shield-checkmark-outline"
              size={26}
              color="#FFFFFF"
            />
          </View>
        </View>

        <Text style={styles.title}>Enter the 6-digit code</Text>

        <Text style={styles.subtitle}>
          We sent a verification code to{" "}
          <Text style={styles.email}>{email}</Text>. Enter it below to continue.
        </Text>

        {error ? (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle" size={16} color="#DC2626" />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <Pressable
          style={styles.otpRow}
          onPress={() => inputRef.current?.focus()}
          disabled={verifying}
        >
          {Array.from({ length: 6 }).map((_, index) => {
            const digit = code[index];
            return (
              <View
                key={index}
                style={[
                  styles.otpBox,
                  digit !== undefined && styles.otpBoxFilled,
                ]}
              >
                {digit ? <Text style={styles.otpDigit}>{digit}</Text> : null}
              </View>
            );
          })}
        </Pressable>

        <TextInput
          ref={inputRef}
          value={code}
          onChangeText={(value) => {
            if (verifying || verifyLockRef.current) return;
            const digits = value.replace(/\D/g, "").slice(0, 6);
            setError("");
            setCode(digits);
            if (digits.length === 6) void handleVerify(digits);
          }}
          style={styles.hiddenInput}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          keyboardType="number-pad"
          editable={!verifying}
        />

        {isVerifyingCode ? (
          <View style={styles.verifyingRow}>
            <ActivityIndicator size="small" color={theme.primary} />
            <Text style={styles.verifyingText}>Verifying your email…</Text>
          </View>
        ) : (
          <Pressable
            style={styles.verifyButton}
            onPress={() => void handleVerify(code)}
            disabled={code.length !== 6}
          >
            <Text style={styles.verifyButtonText}>Verify email</Text>
            <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
          </Pressable>
        )}

        <View style={styles.resendRow}>
          {canResend ? (
            <Pressable onPress={handleResend}>
              <Text style={styles.resendLink}>Resend code</Text>
            </Pressable>
          ) : (
            <Text style={styles.resendText}>Resend in {resendIn}s</Text>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

function createStyles(t: Theme) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: t.background },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 14,
    },
    circleBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: t.surfaceMuted,
      justifyContent: "center",
      alignItems: "center",
    },
    headerTitle: { fontSize: 18, color: t.textDark, letterSpacing: -0.4 },
    body: { flex: 1, paddingHorizontal: 24, justifyContent: "center" },
    iconHalo: {
      alignSelf: "center",
      width: 84,
      height: 84,
      borderRadius: 42,
      backgroundColor: t.primary + "1A",
      justifyContent: "center",
      alignItems: "center",
      marginBottom: 24,
    },
    brandIcon: { width: 56, height: 56, alignSelf: "center", marginBottom: 24 },
    iconCircle: {
      width: 60,
      height: 60,
      borderRadius: 30,
      backgroundColor: t.primary,
      justifyContent: "center",
      alignItems: "center",
    },
    title: {
      fontSize: 28,
      color: t.textDark,
      textAlign: "center",
      marginBottom: 12,
      letterSpacing: -0.7,
    },
    subtitle: {
      fontSize: 15,
      color: t.textGray,
      textAlign: "center",
      marginBottom: 28,
      lineHeight: 22,
    },
    email: { color: t.textDark, fontWeight: "600" },
    errorBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      backgroundColor: "#FEF2F2",
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      marginBottom: 16,
    },
    errorText: { flex: 1, color: "#DC2626", fontSize: 13 },
    otpRow: {
      flexDirection: "row",
      justifyContent: "center",
      gap: 10,
      marginBottom: 24,
    },
    otpBox: {
      width: 46,
      height: 60,
      borderRadius: 14,
      borderWidth: 1.5,
      borderColor: t.hairline,
      backgroundColor: t.card,
      justifyContent: "center",
      alignItems: "center",
    },
    otpBoxFilled: { borderColor: t.primary, backgroundColor: t.primarySoft },
    otpDigit: { fontSize: 26, color: t.textDark },
    hiddenInput: { width: 1, height: 1, opacity: 0 },
    verifyingRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      marginBottom: 16,
      minHeight: 50,
    },
    verifyingText: { fontSize: 13, color: t.textGray },
    verifyButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 9,
      minHeight: 50,
      borderRadius: 13,
      backgroundColor: t.primary,
      marginBottom: 16,
    },
    verifyButtonText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
    resendRow: { alignItems: "center", marginTop: 4 },
    resendLink: { fontSize: 14, color: t.primary, fontWeight: "700" },
    resendText: { fontSize: 14, color: t.textGray },
  });
}
