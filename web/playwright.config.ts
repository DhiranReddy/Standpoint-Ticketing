import { defineConfig } from "@playwright/test";

/** Everything runs on ports of its own, so a copy you have open isn't touched. */
const [SITE, API, PAY, AUTH] = [3200, 8210, 8211, 8212].map((port) => `http://localhost:${port}`);
const python = process.env.PYTHON ?? ".venv/bin/python";

export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  timeout: 60_000,
  forbidOnly: !!process.env.CI,
  reporter: "list",
  use: {
    baseURL: SITE,
    trace: "retain-on-failure",
    // The Chrome that's already here. Without 3D, the seat map takes over, as it does on old devices.
    channel: "chrome",
    launchOptions: { args: ["--disable-3d-apis"] },
  },
  webServer: [
    { command: "node e2e/sign-in.mjs", port: 8212, env: { PORT: "8212", SITE } },
    { command: "python3 ../tools/fake_razorpay.py", url: `${PAY}/checkout.js`, env: { PORT: "8211", SITE, API } },
    {
      command: `${python} -m uvicorn main:app --port 8210`, cwd: "../api", url: `${API}/api/cities`, timeout: 120_000,
      env: {
        DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://localhost:5432/standpoint_e2e", SITE_URL: SITE, AUTH_URL: AUTH, TMDB_API_KEY: "", RESEND_API_KEY: "",
        RAZORPAY_KEY_ID: "rzp_test_local", RAZORPAY_KEY_SECRET: "local-key-secret", RAZORPAY_WEBHOOK_SECRET: "local-webhook-secret", RAZORPAY_API: `${PAY}/v1`, RAZORPAY_CHECKOUT: `${PAY}/checkout.js`,
      },
    },
    { command: "npm run build && npm start -- -p 3200", url: SITE, timeout: 240_000, env: { API_URL: API } },
  ],
});
