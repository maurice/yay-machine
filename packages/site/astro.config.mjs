import { fileURLToPath } from "node:url";
import { unified } from "@astrojs/markdown-remark";
import react from "@astrojs/react";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import starlightLinksValidator from "starlight-links-validator";
import { stylexIntegration } from "./stylex.integration.mjs";

const tryItBadge = {
  text: "",
  variant: "tip",
  class: "ph-duotone ph-cursor",
  title: "Try the interactive demo",
};

// https://astro.build/config
export default defineConfig({
  site: "https://yay-machine.js.org/",
  markdown: {
    processor: unified(),
  },
  integrations: [
    starlight({
      title: "yay-machine",
      favicon: "/favicon.svg",
      customCss: [
        "./src/styles/custom.css",
        "@phosphor-icons/web/regular",
        "@phosphor-icons/web/bold",
        "@phosphor-icons/web/duotone",
        "@phosphor-icons/web/fill",
      ],
      social: [
        {
          icon: "github",
          label: "GitHub",
          href: "https://github.com/maurice/yay-machine",
        },
      ],
      editLink: {
        baseUrl:
          "https://github.com/maurice/yay-machine/edit/main/packages/site/",
      },
      lastUpdated: true,
      sidebar: [
        {
          label: "Intro",
          items: [
            { label: "Quick Start", link: "quick-start/", badge: tryItBadge },
          ],
        },
        {
          label: "Reference",
          items: [{ autogenerate: { directory: "reference" } }],
        },
        {
          label: "Examples",
          items: [
            {
              label: "Toggle (on/off)",
              link: "examples/toggle/",
              badge: tryItBadge,
            },
            {
              label: "Counter (1, 2, 3 ...)",
              link: "examples/counter/",
              badge: tryItBadge,
            },
            {
              label: "Guess the number",
              link: "examples/guess/",
              badge: tryItBadge,
            },
            {
              label: "Login",
              link: "examples/login/",
            },
            {
              label: "Health (game component)",
              link: "examples/health/",
            },
            {
              label: "Tape (VCR)",
              link: "examples/tape/",
              badge: tryItBadge,
            },
            {
              label: "STOMP parser",
              link: "examples/stomp-parser/",
            },
            {
              label: "Stock tickers",
              link: "examples/stock-tickers/",
              badge: tryItBadge,
            },
            {
              label: "Elevator",
              link: "examples/elevator/",
            },
            {
              label: "Elevators controller",
              link: "examples/elevators-controller/",
            },
          ],
        },
        {
          label: "Articles",
          items: [{ autogenerate: { directory: "articles" } }],
        },
        {
          label: "Experiments",
          badge: { text: "WIP", variant: "danger" },
          collapsed: true,
          items: [{ autogenerate: { directory: "experiments" } }],
        },
      ],
      logo: {
        src: "./src/assets/logo.png",
        replacesTitle: true,
      },
      plugins: [starlightLinksValidator()],
    }),
    react(),
    stylexIntegration(),
  ],
  vite: {
    server: {
      fs: {
        // Bun's global store puts these browser assets outside the workspace.
        // Setting allow explicitly replaces Vite's automatic workspace root.
        allow: [
          fileURLToPath(new URL("../../", import.meta.url)),
          fileURLToPath(
            new URL("./style/", import.meta.resolve("@astrojs/starlight")),
          ),
          fileURLToPath(new URL(".", import.meta.resolve("@astrojs/react"))),
          fileURLToPath(
            new URL("../", import.meta.resolve("@phosphor-icons/web/duotone")),
          ),
        ],
      },
    },
    define: {
      "process.env": JSON.stringify({}),
    },
  },
});
