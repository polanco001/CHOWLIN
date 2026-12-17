import { useAuth } from "@/context/AuthContext";
import {
  loadSavedAddresses,
  saveSavedAddresses,
  type SavedAddress,
} from "@/lib/addresses";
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

type Address = SavedAddress;

export default function AddressManagerModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { theme } = useTheme();
  const { user } = useAuth();
  const styles = createStyles(theme);

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [showForm, setShowForm] = useState(false);

  const [label, setLabel] = useState("Home");
  const [address, setAddress] = useState("");
  const [zone, setZone] = useState("Eziobodo");

  useEffect(() => {
    if (!visible) return;

    let active = true;

    (async () => {
      const stored = await loadSavedAddresses(user?.id);
      if (active) {
        setAddresses(stored);
        setShowForm(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [visible, user?.id]);

  const persist = async (next: Address[]) => {
    setAddresses(next);

    try {
      await saveSavedAddresses(user?.id, next);
    } catch {
      Alert.alert(
        "Not saved",
        "Your address was changed but could not be saved on this device.",
      );
    }
  };

  const handleSave = async () => {
    const cleanAddress = address.trim();
    const cleanZone = zone.trim();

    if (!cleanAddress) {
      return Alert.alert("Error", "Please enter an address.");
    }

    if (!cleanZone) {
      return Alert.alert("Error", "Please enter your delivery zone.");
    }

    const newAddress: Address = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      label,
      address: cleanAddress,
      zone: cleanZone,
    };

    await persist([...addresses, newAddress]);
    setShowForm(false);
    setAddress("");
    Alert.alert("Saved", "Address saved.");
  };

  const handleDelete = async (id: string) => {
    await persist(addresses.filter((item) => item.id !== id));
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
            onPress={showForm ? () => setShowForm(false) : onClose}
            style={styles.headerBtn}
          >
            <Ionicons
              name={showForm ? "arrow-back" : "close"}
              size={24}
              color={theme.textDark}
            />
          </Pressable>
          <Text style={styles.headerTitle}>
            {showForm ? "New Address" : "Saved Addresses"}
          </Text>
          <View style={{ width: 40 }} />
        </View>

        {showForm ? (
          <ScrollView contentContainerStyle={styles.content}>
            <Text style={styles.label}>Address Label</Text>
            <View style={styles.chipRow}>
              {["Home", "Work", "School", "Other"].map((l) => (
                <Pressable
                  key={l}
                  style={[styles.chip, label === l && styles.chipActive]}
                  onPress={() => setLabel(l)}
                >
                  <Text
                    style={[styles.chipText, label === l && { color: "#FFF" }]}
                  >
                    {l}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>Street / Hostel Name</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Aroma Lodge"
              value={address}
              onChangeText={setAddress}
            />

            <Text style={styles.label}>Delivery Zone</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Eziobodo"
              value={zone}
              onChangeText={setZone}
            />

            <Pressable style={styles.saveBtn} onPress={() => void handleSave()}>
              <Text style={styles.saveBtnText}>Save Address</Text>
            </Pressable>
          </ScrollView>
        ) : (
          <ScrollView contentContainerStyle={styles.content}>
            {addresses.length === 0 ? (
              <View style={styles.emptyBox}>
                <Ionicons
                  name="location-outline"
                  size={60}
                  color={theme.textLight}
                />
                <Text style={styles.emptyTitle}>No addresses yet</Text>
                <Text style={styles.emptyText}>
                  Add your home or work address for faster checkout.
                </Text>
              </View>
            ) : (
              addresses.map((item) => (
                <View key={item.id} style={styles.addressCard}>
                  <View style={styles.addressIcon}>
                    <Ionicons name="location" size={20} color={theme.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.addressLabel}>{item.label}</Text>
                    <Text style={styles.addressText}>
                      {item.address}, {item.zone}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => void handleDelete(item.id)}
                    hitSlop={8}
                  >
                    <Ionicons name="trash-outline" size={20} color="#DC2626" />
                  </Pressable>
                </View>
              ))
            )}
          </ScrollView>
        )}

        {!showForm && (
          <View style={styles.footer}>
            <Pressable style={styles.saveBtn} onPress={() => setShowForm(true)}>
              <Text style={styles.saveBtnText}>+ Add New Address</Text>
            </Pressable>
          </View>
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
    content: { padding: 24, flexGrow: 1 },
    label: {
      fontSize: 13,
      fontWeight: "600",
      color: t.textGray,
      marginBottom: 8,
      marginTop: 16,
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
    },
    chipRow: { flexDirection: "row", gap: 10, marginBottom: 10 },
    chip: {
      paddingHorizontal: 16,
      paddingVertical: 8,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: t.border,
      backgroundColor: t.card,
    },
    chipActive: { backgroundColor: t.primary, borderColor: t.primary },
    chipText: { fontSize: 14, fontWeight: "600", color: t.textDark },
    saveBtn: {
      backgroundColor: t.primary,
      paddingVertical: 16,
      borderRadius: 12,
      alignItems: "center",
      marginTop: 30,
    },
    saveBtnText: { color: "#FFF", fontSize: 16, fontWeight: "800" },
    emptyBox: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      marginTop: 100,
    },
    emptyTitle: {
      fontSize: 20,
      fontWeight: "800",
      color: t.textDark,
      marginTop: 16,
    },
    emptyText: {
      fontSize: 14,
      color: t.textGray,
      textAlign: "center",
      marginTop: 8,
      paddingHorizontal: 20,
    },
    addressCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      backgroundColor: t.card,
      padding: 16,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: t.border,
      marginBottom: 12,
    },
    addressIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: t.primary + "10",
      justifyContent: "center",
      alignItems: "center",
    },
    addressLabel: {
      fontSize: 16,
      fontWeight: "700",
      color: t.textDark,
      marginBottom: 4,
    },
    addressText: { fontSize: 13, color: t.textGray },
    footer: { padding: 20, borderTopWidth: 1, borderTopColor: t.hairline },
  });
}
