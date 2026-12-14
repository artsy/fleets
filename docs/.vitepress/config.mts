import { defineConfig } from "vitepress"
import { withMermaid } from "vitepress-plugin-mermaid"

export default withMermaid(
  defineConfig({
    title: "fleets",
    description:
      "Roll out the same change across many repos: fleets, blueprints, minions.",
    // Served at https://artsy.github.io/fleets/ by GitHub Pages.
    base: "/fleets/",
    cleanUrls: true,
    head: [
      [
        "link",
        { rel: "icon", type: "image/svg+xml", href: "/fleets/icon.svg" },
      ],
      [
        "link",
        {
          rel: "alternate icon",
          type: "image/png",
          href: "/fleets/favicon.png",
        },
      ],
      ["meta", { name: "theme-color", content: "#081A40" }],
    ],
    themeConfig: {
      logo: {
        light: "/logo.svg",
        dark: "/logo-dark.svg",
        alt: "fleets",
      },
      siteTitle: false,
      nav: [
        { text: "Guide", link: "/guide/getting-started" },
        { text: "Reference", link: "/reference/cli" },
      ],
      sidebar: [
        {
          text: "Guide",
          items: [
            { text: "Getting started", link: "/guide/getting-started" },
            { text: "Philosophy", link: "/guide/philosophy" },
            { text: "Concepts", link: "/guide/concepts" },
            { text: "Writing a blueprint", link: "/guide/blueprints" },
            { text: "Jobs and policy", link: "/guide/jobs-and-policy" },
            { text: "Agents and models", link: "/guide/agents-and-models" },
            { text: "Repo settings", link: "/guide/repo-settings" },
            { text: "Security", link: "/guide/security" },
            { text: "Using with agents", link: "/guide/agents" },
          ],
        },
        {
          text: "Reference",
          items: [
            { text: "CLI", link: "/reference/cli" },
            { text: "Built-in blueprints", link: "/reference/blueprints" },
          ],
        },
      ],
      socialLinks: [
        { icon: "github", link: "https://github.com/artsy/fleets" },
      ],
      search: { provider: "local" },
    },
  }),
)
