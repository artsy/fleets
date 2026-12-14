import { defineConfig } from "vitepress"

export default defineConfig({
  title: "fleets",
  description:
    "Roll out the same change across many repos: fleets, blueprints, minions.",
  cleanUrls: true,
  themeConfig: {
    nav: [
      { text: "Guide", link: "/guide/getting-started" },
      { text: "Reference", link: "/reference/cli" },
    ],
    sidebar: [
      {
        text: "Guide",
        items: [
          { text: "Getting started", link: "/guide/getting-started" },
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
    socialLinks: [{ icon: "github", link: "https://github.com/artsy/fleets" }],
    search: { provider: "local" },
  },
})
