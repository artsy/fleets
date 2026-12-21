// @ts-check
import starlight from "@astrojs/starlight"
import { defineConfig } from "astro/config"
import mermaid from "astro-mermaid"

// Served at https://artsy.github.io/fleets/ by GitHub Pages.
export default defineConfig({
  site: "https://artsy.github.io",
  base: "/fleets",
  integrations: [
    // Must come before Starlight so diagrams are handled first.
    mermaid({ autoTheme: true }),
    starlight({
      title: "fleets",
      description:
        "Roll out the same change across many repos: fleets, blueprints, minions.",
      logo: {
        light: "./src/assets/logo.svg",
        dark: "./src/assets/logo-dark.svg",
        replacesTitle: true,
      },
      favicon: "/icon.svg",
      social: [
        {
          icon: "github",
          label: "GitHub",
          href: "https://github.com/artsy/fleets",
        },
      ],
      customCss: ["./src/styles/custom.css"],
      sidebar: [
        {
          label: "Guide",
          items: [
            { label: "Getting started", slug: "guide/getting-started" },
            { label: "Philosophy", slug: "guide/philosophy" },
            { label: "Concepts", slug: "guide/concepts" },
            { label: "How it works", slug: "guide/how-it-works" },
            { label: "Writing a blueprint", slug: "guide/blueprints" },
            { label: "Jobs and policy", slug: "guide/jobs-and-policy" },
            { label: "Agents and models", slug: "guide/agents-and-models" },
            { label: "Repo overrides", slug: "guide/repo-settings" },
            { label: "Security", slug: "guide/security" },
            { label: "Using with agents", slug: "guide/agents" },
            { label: "Roadmap", slug: "guide/roadmap" },
            { label: "Inspiration", slug: "guide/inspiration" },
          ],
        },
        {
          label: "Reference",
          items: [
            { label: "CLI", slug: "reference/cli" },
            { label: "Built-in blueprints", slug: "reference/blueprints" },
            { label: "Development", slug: "reference/development" },
          ],
        },
      ],
    }),
  ],
})
