const { test } = require("node:test");
const { rendererTestOptions, runRendererTest } = require("./renderer-test.cjs");

test(
  "import buttons are the only file pickers in the tab order and have readable light theme details",
  rendererTestOptions,
  () =>
    runRendererTest(
      `
    import { createRoot } from "react-dom/client";
    import { AddAccountPage } from "@/pages/AddAccountPage";
    import { ImportPage } from "@/pages/ImportPage";
    import "@/index.css";

    const root = createRoot(document.getElementById("root"));
    root.render(<AddAccountPage onNavigate={() => root.render(<ImportPage />)} />);
  `,
      async (waitFor) => {
        function choice(title: string) {
          return Array.from(document.querySelectorAll("button")).find(
            (item) => item.querySelector(".choice-card__title")?.textContent === title,
          );
        }

        function checkPicker(title: string, accept: string) {
          const button = choice(title);
          const input = document.querySelector<HTMLInputElement>(
            `input[type="file"][accept="${accept}"]`,
          );
          if (!button || button.disabled || button.tabIndex < 0 || !input)
            throw new Error(`Missing keyboard control for ${title}`);
          button.focus();
          input.focus();
          if (document.activeElement !== button || !button.getClientRects().length)
            throw new Error(`Hidden input can take focus from ${title}`);
          let opened = false;
          input.addEventListener("click", (event) => {
            event.preventDefault();
            opened = true;
          });
          button.click();
          if (!opened) throw new Error(`${title} did not activate its file picker`);
        }

        function luminance(color: string) {
          const ctx = document.createElement("canvas").getContext("2d");
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
          const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data, (channel) => {
            const value = channel / 255;
            return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        }

        await waitFor(() => document.querySelector(".choice-card"), "Add account did not mount");
        checkPicker("Import QR Code", "image/*");
        const detail = document.querySelector(".choice-card__detail");
        const foreground = luminance(getComputedStyle(detail).color);
        const background = luminance(getComputedStyle(detail.closest("button")).backgroundColor);
        if ((background + 0.05) / (foreground + 0.05) < 4.5)
          throw new Error("Light theme import details must meet 4.5:1 contrast");

        choice("Import").click();
        await waitFor(
          () => document.querySelector('input[accept=".txt,text/plain"]'),
          "Import did not mount",
        );
        checkPicker("Import from WinOTP (old)", ".json,application/json");
        checkPicker("Import from WinAuth", ".txt,text/plain");
      },
    ),
);
