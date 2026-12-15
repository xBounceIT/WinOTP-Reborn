const { test } = require("node:test");
const { rendererTestOptions, runRendererTest } = require("./renderer-test.cjs");

test("manual edits retain the exact period and show save errors inline", rendererTestOptions, () =>
  runRendererTest(
    `
    import { createElement } from "react";
    import { createRoot } from "react-dom/client";
    import { ManualEntryPage } from "@/pages/ManualEntryPage";
    import "@/index.css";
    createRoot(document.getElementById("root")).render(createElement(ManualEntryPage, {
      account: { issuer: "Example", secret: "JBSWY3DPEHPK3PXP", period: 45 },
      onSave: async (input, onError) => {
        window.submittedPeriod = input.period;
        onError("period", "Invalid period.");
      }
    }));
  `,
    async (waitFor) => {
      await waitFor(() => document.getElementById("period"), "Period field did not mount");
      const input = document.querySelector<HTMLInputElement>("#period");
      const alert = () => document.querySelector('[role="alert"]');
      const changePeriod = (value: string) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      };
      if (input.value !== "45") throw new Error("Original period was lost");
      for (const value of ["0", "60.000000000000001"]) {
        changePeriod(value);
        await waitFor(() => !alert(), "Editing did not clear the previous error");
        input.form.requestSubmit();
        await waitFor(() => alert()?.textContent === "Invalid period.", "Missing inline error");
        if (
          input.getAttribute("aria-invalid") !== "true" ||
          input.getAttribute("aria-describedby") !== alert()?.id ||
          document.querySelectorAll('[aria-invalid="true"]').length !== 1
        ) {
          throw new Error("Only the period should be linked to the validation error");
        }
        if (
          (window as unknown as { submittedPeriod: string }).submittedPeriod !== value ||
          input.value !== value
        ) {
          throw new Error("The period changed before validation or after rejection");
        }
      }
    },
  ),
);
