const { test } = require("node:test");
const { rendererTestOptions, runRendererTest } = require("./renderer-test.cjs");

test(
  "the expanded sidebar excludes covered controls and restores focus on dismissal",
  rendererTestOptions,
  () =>
    runRendererTest(
      `
      import { createRoot } from "react-dom/client";
      import { NavigationRail } from "@/components/NavigationRail";
      import { TooltipProvider } from "@/components/ui/tooltip";
      import "@/index.css";

      createRoot(document.getElementById("root")).render(
        <TooltipProvider>
          <NavigationRail route="home" isUpdateAvailable={false} onNavigate={() => {}}>
            <input aria-label="Search accounts" />
          </NavigationRail>
        </TooltipProvider>
      );
    `,
      async (waitFor) => {
        await waitFor(() => document.querySelector("input"), "Search did not mount");
        const search = document.querySelector("input");
        const toggle = document.querySelector<HTMLButtonElement>(".nav-toggle");
        const settings = document.querySelector<HTMLButtonElement>('[aria-label="Settings"]');
        const scrim = document.querySelector<HTMLButtonElement>(".nav-scrim");
        for (const dismiss of ["Escape", "backdrop"]) {
          toggle.focus();
          toggle.click();
          await waitFor(() => toggle.ariaExpanded === "true", "Sidebar did not open");
          settings.focus();
          search.focus();
          if (document.activeElement !== settings || scrim.tabIndex >= 0)
            throw new Error("Covered controls or the backdrop can take keyboard focus");
          if (dismiss === "Escape") {
            settings.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
          } else {
            scrim.click();
          }
          await waitFor(() => toggle.ariaExpanded === "false", "Sidebar did not close");
          if (document.activeElement !== toggle) throw new Error("Lost focus after " + dismiss);
          search.focus();
          if (document.activeElement !== search) throw new Error("Search is still unavailable");
        }
      },
    ),
);

test(
  "repeated moves follow one account and stop at the boundary or on focus change",
  rendererTestOptions,
  () =>
    runRendererTest(
      `
      import { createRoot } from "react-dom/client";
      import { HomePage } from "@/pages/HomePage";
      import { TooltipProvider } from "@/components/ui/tooltip";
      import "@/index.css";

      const accounts = ["A", "B", "C"].map(id => ({
        id, issuer: id, accountName: "", digits: 6, period: 30,
      }));
      window.moves = [];
      window.winotp = { core: {
        sortAccounts: async ({ accounts }) => accounts,
        orderProject: (request) => new Promise(resolve => window.moves.push({ ...request, resolve })),
      } };
      createRoot(document.getElementById("root")).render(
        <TooltipProvider>
          <HomePage accounts={accounts} sort="CustomOrder" customOrderIds={[]}
            codes={{}} accountTiming={{}} onCustomOrderChange={() => {}} />
        </TooltipProvider>
      );
    `,
      async (waitFor) => {
        const { moves } = window as unknown as {
          moves: {
            orderIds: string[];
            draggedId: string;
            insertionIndex: number;
            resolve: (ids: string[]) => void;
          }[];
        };
        const move = (direction: string) =>
          document.querySelector<HTMLButtonElement>(`button[aria-label="Move A ${direction}"]`);
        const order = () =>
          Array.from(document.querySelectorAll(".account-card__issuer"), (e) => e.textContent).join(
            "",
          );
        await waitFor(() => move("down"), "Move controls did not mount");
        const down = move("down");
        down.focus();
        down.click();
        await waitFor(
          () => document.querySelector('[aria-busy="true"]'),
          "Projection did not start",
        );
        if (document.activeElement !== down) throw new Error("Lost focus during projection");
        down.click();
        if (moves[1]) throw new Error("Concurrent move requests");
        moves[0].resolve(["B", "A", "C"]);
        await waitFor(() => moves.length === 2, "Second activation was dropped");
        if (
          moves[1].orderIds.join("") !== "BAC" ||
          moves[1].draggedId !== "A" ||
          moves[1].insertionIndex !== 3
        )
          throw new Error("Second move used a stale order or the wrong account");
        moves[1].resolve(["B", "C", "A"]);
        await waitFor(() => order() === "BCA", "Second move did not render");
        down.click();
        if (
          document.activeElement !== down ||
          down.ariaDisabled !== "true" ||
          down.tabIndex !== -1 ||
          moves[2] !== undefined
        )
          throw new Error("Boundary activation lost focus or moved the account again");

        const up = move("up");
        up.focus();
        up.click();
        up.click();
        const search = document.querySelector("input");
        search.focus();
        moves[2].resolve(["B", "A", "C"]);
        await waitFor(() => order() === "BAC", "Move up did not render");
        if (document.activeElement !== search || moves.length !== 3)
          throw new Error("Reordering stole focus or continued after the user left");
      },
    ),
);
