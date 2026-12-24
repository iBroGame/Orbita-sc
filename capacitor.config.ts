import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.orbitasc.app",
  appName: "Orbita",
  webDir: "dist/client",
  server: {
    androidScheme: "http",
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
