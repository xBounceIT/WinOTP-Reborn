const { test } = require("node:test");
const { rendererTestOptions, runRendererTest } = require("./renderer-test.cjs");

test(
  "account deletion requires confirmation, restores focus on cancel and clears the request on lock",
  rendererTestOptions,
  () =>
    runRendererTest(
      `
    import { defaultSettings } from "@/lib/types";

    const accounts = ["personal", "work"].map((id) => ({
      id, issuer: "Example", accountName: id + "@example.test",
      secret: "", algorithm: "SHA1", digits: 6, period: 30,
      createdAt: "2026-08-05T00:00:00.000Z", usageCount: 0,
    }));
    accounts.push({ ...accounts[0], id: "long", accountName: "a".repeat(1350) });
    const status = { pinSet: true, passwordSet: false, remotePinSet: false, remotePasswordSet: false };
    window.deletedAccounts = [];
    window.winotp = {
      settings: { get: async () => ({
        success: true, settings: { ...defaultSettings, accountSortOption: "CustomOrder", autoLock: "0", pinProtection: true, webBridgeNoticeDismissed: true },
        persistable: false,
      }) },
      security: {
        getStatus: async () => ({ success: true, ...status }),
        getWindowsHelloAvailability: async () => ({ success: true, status: "unavailable" }),
        verifyCredential: async (kind, value) => ({
          success: true, credentialAvailable: true, verified: kind === "pin" && value === "1234",
        }),
      },
      accounts: {
        list: async () => ({ accounts, issues: [], migration: { status: "completed" } }),
        delete: async (id) => {
          window.deletedAccounts.push(id);
          return { success: true };
        },
      },
      core: {
        sortAccounts: async ({ accounts }) => accounts,
        reconcileProtection: async () => ({
          pinEnabled: true, passwordEnabled: false,
          remotePinEnabled: false, remotePasswordEnabled: false, windowsHelloEnabled: false,
          presentation: { shouldShowLockScreen: true },
        }),
      },
      totp: { previews: async (ids) => ids.map(() => ({
        code: "123456", nextCode: "141414", remainingSeconds: 30,
      })) },
      onSessionChanged: (listener) => {
        window.lockSession = () => listener({ reason: "lock-screen" });
        return () => {};
      },
      onTrayUsageRecorded: () => () => {},
      setTrayState: () => {},
      setTitleBarTheme: () => {},
    };

    await import("@/main");
  `,
      async (waitFor) => {
        const testWindow = window as unknown as {
          deletedAccounts: string[];
          lockSession: () => void;
        };
        const dialog = () => document.querySelector<HTMLElement>('[role="alertdialog"]');
        const workDelete = () =>
          document.querySelector<HTMLButtonElement>(
            'button[aria-label="Delete Example (work@example.test)"]',
          );
        const button = (root: ParentNode, label: string) =>
          Array.from(root.querySelectorAll("button")).find(
            (item) => item.textContent?.trim() === label,
          );

        async function unlock() {
          const lockScreen = () => document.querySelector<HTMLDialogElement>("dialog[open]");
          await waitFor(
            () => lockScreen()?.textContent?.includes("WinOTP is locked"),
            "App did not lock",
          );
          const input = lockScreen()?.querySelector("input");
          const unlockButton = button(lockScreen(), "Unlock");
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(
            input,
            "1234",
          );
          input.dispatchEvent(new Event("input", { bubbles: true }));
          unlockButton.click();
          await waitFor(
            () => document.querySelector(".account-card"),
            "Account list did not become available after unlocking",
          );
        }

        async function openConfirmation() {
          workDelete().click();
          await waitFor(dialog, "Deletion did not open an in-app confirmation");
          const title = document.getElementById(dialog().getAttribute("aria-labelledby") ?? "");
          const description = document.getElementById(
            dialog().getAttribute("aria-describedby") ?? "",
          );
          if (
            !title?.textContent?.trim() ||
            description?.tabIndex >= 0 ||
            !description?.textContent?.includes("Example (work@example.test)")
          ) {
            throw new Error(
              "Deletion confirmation needs an accessible title and must identify the account",
            );
          }
          if (testWindow.deletedAccounts.length !== 0)
            throw new Error("Deleted before confirmation");
        }

        await unlock();
        for (const name of ["personal", "work"]) {
          const label = `Example (${name}@example.test)`;
          for (const action of [
            `Copy ${label} code`,
            `Edit ${label}`,
            `Delete ${label}`,
            `Drag ${label} to reorder`,
            `Move ${label} up`,
            `Move ${label} down`,
          ]) {
            if (document.querySelectorAll(`button[aria-label="${action}"]`).length !== 1)
              throw new Error(`Expected one action named ${action}`);
          }
        }
        const longDelete = document.querySelector<HTMLButtonElement>(
          'button[aria-label^="Delete Example (aaaa"]',
        );
        longDelete.click();
        await waitFor(
          () => dialog() && document.activeElement === button(dialog(), "Cancel"),
          "Cancel did not receive initial focus",
        );
        if (
          dialog().querySelector("p")?.tabIndex !== 0 ||
          dialog().offsetHeight > innerHeight ||
          dialog().scrollHeight > dialog().clientHeight ||
          dialog().scrollWidth > dialog().clientWidth
        ) {
          throw new Error("A long name must scroll by keyboard without hiding the controls");
        }
        button(dialog(), "Cancel").click();
        await waitFor(
          () => !dialog() && document.activeElement === longDelete,
          "Lost focus on cancel",
        );

        await openConfirmation();
        button(dialog(), "Cancel").click();
        await waitFor(
          () => !dialog() && document.activeElement === workDelete(),
          "Cancel did not restore focus to the invoking account button",
        );

        await openConfirmation();
        testWindow.lockSession();
        await waitFor(() => !dialog(), "The deletion prompt survived a session lock");
        await unlock();
        if (dialog()) throw new Error("A stale deletion prompt reopened after unlocking");

        await openConfirmation();
        button(dialog(), "Delete").click();
        await waitFor(() => !workDelete(), "The confirmed account remained in the account list");
        await waitFor(
          () =>
            document.activeElement === document.querySelector('button[aria-label="Add account"]'),
          "Confirmation lost focus when the deleted account disappeared",
        );
        if (
          testWindow.deletedAccounts.join(",") !== "work" ||
          !document.querySelector('button[aria-label="Delete Example (personal@example.test)"]')
        ) {
          throw new Error("Confirmation must delete only the selected account");
        }
      },
    ),
);
