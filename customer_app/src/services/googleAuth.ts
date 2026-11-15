import * as Google from "expo-auth-session/providers/google";

export function useGoogleAuthRequest() {
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    clientId:
      "273650108443-8sio1jkphvuluc8h9cct81kporbsqol3.apps.googleusercontent.com",
    androidClientId:
      "273650108443-8sio1jkphvuluc8h9cct81kporbsqol3.apps.googleusercontent.com",
    iosClientId:
      "273650108443-8sio1jkphvuluc8h9cct81kporbsqol3.apps.googleusercontent.com",
  });

  return {
    promptAsync,
    response,
    isReady: !!request,
  };
}
