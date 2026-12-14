import pkg from "../../../package.json"

// Read by the README's version badge (shields.io "endpoint" badge). The repo
// is private, so shields can't read package.json from GitHub directly.
export function GET() {
  return new Response(
    JSON.stringify({
      schemaVersion: 1,
      label: "version",
      message: `v${pkg.version}`,
      color: "081A40",
    }),
    { headers: { "Content-Type": "application/json" } },
  )
}
