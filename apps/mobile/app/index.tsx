import { Redirect } from "expo-router";

// TODO(team): if a valid token is saved, go to "/(tabs)" instead.
export default function Index() {
  return <Redirect href="/(auth)/login" />;
}
