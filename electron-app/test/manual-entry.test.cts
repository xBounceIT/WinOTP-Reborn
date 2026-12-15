const { test } = require("node:test");
const { rendererTestOptions, runRendererTest } = require("./renderer-test.cjs");

test(
  "manual entry replaces obsolete errors and keeps a rejected key marked until corrected",
  rendererTestOptions,
  () =>
    runRendererTest(
      `
    import { defaultSettings } from "@/lib/types";
    const validKey = "JBSWY3DPEHPK3PXP";
    window.saves = 0;
    window.checks = 0;
    window.winotp = {
      settings: { get: async () => ({
        success: true, persistable: false,
        settings: { ...defaultSettings, autoLock: "0", webBridgeNoticeDismissed: true },
      }) },
      security: {
        getStatus: async () => ({ success: true, pinSet: false, passwordSet: false,
          remotePinSet: false, remotePasswordSet: false }),
        getWindowsHelloAvailability: async () => ({ success: true, status: "unavailable" }),
      },
      accounts: {
        list: async () => ({ accounts: [], issues: [], migration: { status: "completed" } }),
        save: async (account) => {
          window.saves++;
          if (account.secret !== validKey) {
            return { success: false, invalidField: "secret", message: "Invalid Base32 key." };
          }
          if (account.period === "0") {
            return { success: false, invalidField: "period", message: "Invalid period." };
          }
          return { success: true, account: { ...account, period: 45, secret: "" } };
        },
      },
      core: {
        sortAccounts: async ({ accounts }) => accounts,
        reconcileProtection: async () => ({
          pinEnabled: false, passwordEnabled: false, windowsHelloEnabled: false,
          remotePinEnabled: false, remotePasswordEnabled: false,
          presentation: { shouldShowLockScreen: false },
        }),
        isValidOtpSecret: async (key) => {
          if (++window.checks === 1) {
            return new Promise(resolve => { window.finishCheck = () => resolve(key === validKey); });
          }
          return key === validKey;
        },
      },
      totp: { previews: async (ids) => ids.map(() => ({
        code: "123456", nextCode: "654321", remainingSeconds: 30,
      })) },
      onSessionChanged: () => () => {},
      onTrayUsageRecorded: () => () => {},
      setTrayState: () => {},
      setTitleBarTheme: () => {},
    };
    await import("@/main");
  `,
      async (waitFor) => {
        const state = window as unknown as {
          saves: number;
          checks: number;
          finishCheck: () => void;
        };
        const button = (selector: string) => document.querySelector<HTMLButtonElement>(selector);
        const manual = () =>
          Array.from(document.querySelectorAll("button")).find((item) =>
            item.textContent.includes("Manual Entry"),
          );
        const submit = () => button('button[type="submit"]');
        const error = () => document.querySelector('[role="alert"]')?.textContent;
        function fill(id: string, value: string) {
          const input = document.getElementById(id);
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(
            input,
            value,
          );
          input.dispatchEvent(new Event("input", { bubbles: true }));
        }

        await waitFor(() => button('[aria-label="Add account"]'), "Home did not load");
        button('[aria-label="Add account"]').click();
        await waitFor(manual, "Manual entry choice missing");
        manual().click();
        await waitFor(submit, "Manual entry form missing");
        submit().click();
        await waitFor(() => error() === "Enter an issuer or account name.", "Missing name error");
        if (state.saves) throw new Error("Empty submission reached the store");
        fill("issuer", "Demo");
        await waitFor(() => !error(), "Correcting the issuer left a name error");
        fill("account-name", "test@example.test");
        fill("secret", "INVALID-90");
        await waitFor(
          () => document.querySelector<HTMLInputElement>("#secret").value === "INVALID-90",
          "Key not entered",
        );
        submit().click();
        await waitFor(() => error() === "Invalid Base32 key.", "Missing inline key error");
        if (
          document.querySelector(".toast") ||
          document.querySelectorAll('[aria-invalid="true"]').length !== 1 ||
          !document.querySelector('#secret[aria-invalid="true"]')
        ) {
          throw new Error("Only the key should be marked invalid, without a transient toast");
        }
        fill("period", "0");
        fill("secret", "JBSWY3DPEHPK3PXP");
        await waitFor(() => state.finishCheck, "Edited key was not rechecked");
        fill("secret", "STILL-INVALID");
        await waitFor(() => state.checks === 2, "Second edit was not rechecked");
        if (error() !== "Invalid Base32 key.") throw new Error("Invalid edit cleared the error");
        state.finishCheck();
        fill("secret", "\uFEFFjbsw y3dp ehpk 3pxp");
        await waitFor(
          () => state.checks === 3 && !error(),
          "Only the latest key check should clear the error",
        );
        if (state.saves !== 1) throw new Error("Checking the key saved an account");
        submit().click();
        await waitFor(() => error() === "Invalid period.", "Missing inline period error");
        if (
          document.querySelector(".toast") ||
          document.querySelectorAll('[aria-invalid="true"]').length !== 1 ||
          !document.querySelector('#period[aria-invalid="true"]')
        ) {
          throw new Error("Only the period should be marked invalid after correcting the key");
        }
        fill("period", "45");
        await waitFor(() => !error(), "Editing the period left a stale error");
        submit().click();
        await waitFor(
          () => button('[aria-label="Edit Demo (test@example.test)"]'),
          "Corrected entry was not saved",
        );
      },
    ),
);
