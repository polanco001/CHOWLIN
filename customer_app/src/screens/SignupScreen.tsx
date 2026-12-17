import { supabase } from "@/lib/supabase";
import { api } from "@/services/api";
import { Theme, useTheme } from "@/theme/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import {
    ActivityIndicator,
    Image,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const TEAL = "#0C513F";
const USERNAME_PATTERN = /^[a-z0-9_]{3,24}$/;

function normalisePhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits.startsWith("234")) return `0${digits.slice(3)}`;
  return digits;
}

interface Props {
  onSwitchToLogin: () => void;
  onContinueToVerify: (email: string) => void;
}

export default function SignupScreen({
  onSwitchToLogin,
  onContinueToVerify,
}: Props) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSignup = async () => {
    setError("");

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanUsername = username.trim().toLowerCase();
    const rawPhone = phone.trim();

    if (!cleanName || !cleanEmail || !password || !cleanUsername || !rawPhone) {
      setError("Please fill in all fields.");
      return;
    }

    if (!USERNAME_PATTERN.test(cleanUsername)) {
      setError(
        "Username must be 3 to 24 characters: lowercase letters, numbers and underscores only.",
      );
      return;
    }

    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setError("Please enter a valid email address.");
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    const cleanPhone = normalisePhone(rawPhone);
    if (!/^0[789][01]\d{8}$/.test(cleanPhone)) {
      setError("Enter a valid Nigerian phone number, e.g. 08012345678.");
      return;
    }

    setLoading(true);

    try {
      const usernameCheck = await api.checkUsernameAvailability(cleanUsername);

      if (!usernameCheck.success) {
        setError(
          usernameCheck.message || "Could not verify username availability. Please try again.",
        );
        return;
      }

      if (!usernameCheck.data.available) {
        setError(usernameCheck.data.reason || "That username is already taken.");
        return;
      }

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: cleanEmail,
        password: password,
        options: {
          data: {
            full_name: cleanName,
            phone: cleanPhone,
            username: cleanUsername,
          },
        },
      });

      if (signUpError) throw signUpError;

      if (data.session) onSwitchToLogin();
      else onContinueToVerify(cleanEmail);
    } catch (err: any) {
      setError(err.message || "Failed to create account.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        style={styles.kav}
        behavior={Platform.select({ ios: "padding", android: undefined })}
      >
        <ScrollView
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <View style={styles.brandIcon}>
              <Image
                source={require("@/assets/images/chowlin-icon.png")}
                style={styles.brandLogo}
                resizeMode="contain"
              />
            </View>
            <Text style={styles.title}>Create Account</Text>
            <Text style={styles.subtitle}>
              Join Chowlin and get your favorite meals delivered.
            </Text>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Full Name</Text>
            <TextInput
              style={styles.input}
              placeholder="John Doe"
              placeholderTextColor={theme.textLight}
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Username</Text>
            <View style={styles.usernameRow}>
              <Text style={styles.usernameAt}>@</Text>
              <TextInput
                style={[styles.input, styles.usernameInput]}
                placeholder="johndoe"
                placeholderTextColor={theme.textLight}
                value={username}
                onChangeText={(v) =>
                  setUsername(v.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 24))
                }
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Email</Text>
            <TextInput
              style={styles.input}
              placeholder="you@example.com"
              placeholderTextColor={theme.textLight}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Phone Number</Text>
            <TextInput
              style={styles.input}
              placeholder="0801 234 5678"
              placeholderTextColor={theme.textLight}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              maxLength={15}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Password</Text>
            <View style={styles.passwordRow}>
              <TextInput
                style={[styles.input, styles.passwordInput]}
                placeholder="••••••••"
                placeholderTextColor={theme.textLight}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
              />
              <Pressable
                onPress={() => setShowPassword((v) => !v)}
                style={styles.eyeBtn}
                hitSlop={8}
              >
                <Ionicons
                  name={showPassword ? "eye-outline" : "eye-off-outline"}
                  size={20}
                  color={theme.textLight}
                />
              </Pressable>
            </View>
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={16} color="#DC2626" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Pressable
            style={[styles.button, loading && styles.buttonDisabled]}
            onPress={handleSignup}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Text style={styles.buttonText}>Sign Up</Text>
                <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
              </>
            )}
          </Pressable>

          <View style={styles.switchRow}>
            <Text style={styles.switchText}>Already have an account?</Text>
            <Pressable hitSlop={6} onPress={onSwitchToLogin}>
              <Text style={styles.switchLink}>Log in</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function createStyles(t: Theme) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: t.background },
    kav: { flex: 1 },
    body: {
      flexGrow: 1,
      paddingHorizontal: 24,
      paddingVertical: 24,
      justifyContent: "center",
      gap: 20,
    },
    header: { alignItems: "center", gap: 14, marginBottom: 12 },
    brandIcon: {
      width: 76,
      height: 76,
      borderRadius: 22,
      backgroundColor: "#FFFFFF",
      justifyContent: "center",
      alignItems: "center",
      overflow: "hidden",
      borderWidth: 1,
      borderColor: t.border,
    },
    brandLogo: { width: "100%", height: "100%" },
    title: {
      fontSize: 26,
      fontWeight: "800",
      color: t.textDark,
      letterSpacing: -0.4,
    },
    subtitle: {
      fontSize: 14,
      color: t.textGray,
      textAlign: "center",
      lineHeight: 21,
      paddingHorizontal: 12,
    },
    field: { gap: 8 },
    label: { fontSize: 13, fontWeight: "600", color: t.textGray },
    input: {
      backgroundColor: t.card,
      borderRadius: 14,
      paddingHorizontal: 16,
      paddingVertical: 14,
      fontSize: 15,
      color: t.textDark,
      borderWidth: 1,
      borderColor: t.border,
    },

    usernameRow: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: t.card,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: t.border,
      paddingLeft: 16,
    },
    usernameAt: {
      fontSize: 16,
      fontWeight: "700",
      color: t.textGray,
      marginRight: 4,
    },
    usernameInput: {
      flex: 1,
      borderWidth: 0,
      backgroundColor: "transparent",
      paddingLeft: 0,
    },

    passwordRow: { position: "relative" },
    passwordInput: { paddingRight: 48 },
    eyeBtn: {
      position: "absolute",
      right: 14,
      top: "42%",
      transform: [{ translateY: -10 }],
    },
    errorBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      backgroundColor: "#FEF2F2",
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    errorText: { flex: 1, fontSize: 13, color: "#DC2626" },
    button: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      backgroundColor: TEAL,
      borderRadius: 14,
      paddingVertical: 16,
      marginTop: 4,
    },
    buttonDisabled: { opacity: 0.5 },
    buttonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
    switchRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      marginTop: 8,
    },
    switchText: { fontSize: 13, color: t.textGray },
    switchLink: { fontSize: 13, color: TEAL, fontWeight: "700" },
  });
}
