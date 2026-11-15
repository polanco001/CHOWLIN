import { ActivityIndicator, View } from "react-native";

export default function ChowlinCartLoader({
  size = "large",
  background = "transparent",
}: {
  size?: "small" | "large" | "compact";
  background?: string;
}) {
  return (
    <View
      style={{
        padding: 20,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: background,
      }}
    >
      <ActivityIndicator
        size={size === "compact" ? "small" : "large"}
        color="#0C513F"
      />
    </View>
  );
}
