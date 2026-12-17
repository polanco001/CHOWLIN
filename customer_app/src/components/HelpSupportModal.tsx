import { Theme, useTheme } from "@/theme/ThemeContext";
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const FAQS = [
  {
    q: "How long does delivery take?",
    a: "Most deliveries arrive within 20-40 minutes depending on the vendor and your zone.",
  },
  {
    q: "Can I cancel my order?",
    a: "You can cancel an order before the vendor accepts it from the order tracking screen. After the vendor accepts, contact support if there is an issue.",
  },
  {
    q: "How do refunds work?",
    a: "Eligible refunds for cancelled or expired orders are returned to your Chowlin Credit wallet.",
  },
];

export default function HelpSupportModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { theme } = useTheme();
  const styles = createStyles(theme);

  const [screen, setScreen] = useState<"menu" | "report">("menu");
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [issue, setIssue] = useState("");

  const handleSubmit = async () => {
    const message = issue.trim();

    if (message.length < 10) {
      return Alert.alert(
        "Error",
        "Please describe your issue in at least 10 characters.",
      );
    }

    const url = `mailto:support@chowlin.shop?subject=${encodeURIComponent(
      "Chowlin support request",
    )}&body=${encodeURIComponent(message)}`;

    try {
      await Linking.openURL(url);
      setIssue("");
      setScreen("menu");
    } catch {
      Alert.alert(
        "Couldn't open your email app",
        "Please email us at support@chowlin.shop.",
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
          <Pressable
            onPress={screen === "report" ? () => setScreen("menu") : onClose}
            style={styles.headerBtn}
          >
            <Ionicons
              name={screen === "report" ? "arrow-back" : "close"}
              size={24}
              color={theme.textDark}
            />
          </Pressable>
          <Text style={styles.headerTitle}>
            {screen === "report" ? "Report Issue" : "Help & Support"}
          </Text>
          <View style={{ width: 40 }} />
        </View>

        {screen === "menu" ? (
          <ScrollView contentContainerStyle={styles.content}>
            <View style={styles.contactRow}>
              <Pressable
                style={styles.contactBtn}
                onPress={() => {
                  void Linking.openURL("mailto:support@chowlin.shop").catch(
                    () =>
                      Alert.alert(
                        "Couldn't open your email app",
                        "Please email us at support@chowlin.shop.",
                      ),
                  );
                }}
              >
                <Ionicons name="mail" size={28} color="#3B82F6" />
                <Text style={styles.contactText}>Email Support</Text>
              </Pressable>
            </View>

            <Text style={styles.sectionTitle}>Frequently Asked Questions</Text>
            {FAQS.map((faq, i) => (
              <Pressable
                key={i}
                style={styles.faqCard}
                onPress={() => setOpenFaq(openFaq === i ? null : i)}
              >
                <View style={styles.faqHeader}>
                  <Text style={styles.faqQ}>{faq.q}</Text>
                  <Ionicons
                    name={openFaq === i ? "chevron-up" : "chevron-down"}
                    size={18}
                    color={theme.textGray}
                  />
                </View>
                {openFaq === i && <Text style={styles.faqA}>{faq.a}</Text>}
              </Pressable>
            ))}

            <Pressable
              style={styles.reportBtn}
              onPress={() => setScreen("report")}
            >
              <Text style={styles.reportBtnText}>Report a Problem</Text>
            </Pressable>
          </ScrollView>
        ) : (
          <ScrollView contentContainerStyle={styles.content}>
            <Text style={styles.label}>Describe the issue</Text>
            <TextInput
              style={styles.textArea}
              placeholder="What went wrong with your order?"
              multiline
              numberOfLines={6}
              value={issue}
              onChangeText={setIssue}
            />
            <Pressable style={styles.saveBtn} onPress={() => void handleSubmit()}>
              <Text style={styles.saveBtnText}>Send via Email</Text>
            </Pressable>
            <Text style={styles.faqA}>
              This opens your email app with your message ready to send to
              support@chowlin.shop.
            </Text>
          </ScrollView>
        )}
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
    contactRow: { flexDirection: "row", gap: 16, marginBottom: 30 },
    contactBtn: {
      flex: 1,
      backgroundColor: t.card,
      padding: 20,
      borderRadius: 16,
      alignItems: "center",
      borderWidth: 1,
      borderColor: t.border,
    },
    contactText: {
      fontSize: 14,
      fontWeight: "600",
      color: t.textDark,
      marginTop: 8,
    },
    sectionTitle: {
      fontSize: 16,
      fontWeight: "800",
      color: t.textDark,
      marginBottom: 16,
    },
    faqCard: {
      backgroundColor: t.card,
      padding: 16,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 12,
    },
    faqHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    faqQ: {
      flex: 1,
      fontSize: 15,
      fontWeight: "700",
      color: t.textDark,
      paddingRight: 10,
    },
    faqA: { fontSize: 14, color: t.textGray, marginTop: 12, lineHeight: 22 },
    reportBtn: {
      backgroundColor: t.primary + "10",
      padding: 16,
      borderRadius: 12,
      alignItems: "center",
      marginTop: 20,
    },
    reportBtnText: { color: t.primary, fontSize: 16, fontWeight: "800" },
    label: {
      fontSize: 14,
      fontWeight: "700",
      color: t.textDark,
      marginBottom: 12,
    },
    textArea: {
      backgroundColor: t.card,
      borderRadius: 12,
      padding: 16,
      fontSize: 15,
      color: t.textDark,
      borderWidth: 1,
      borderColor: t.border,
      textAlignVertical: "top",
      height: 150,
    },
    saveBtn: {
      backgroundColor: t.primary,
      paddingVertical: 16,
      borderRadius: 12,
      alignItems: "center",
      marginTop: 24,
    },
    saveBtnText: { color: "#FFF", fontSize: 16, fontWeight: "800" },
  });
}
