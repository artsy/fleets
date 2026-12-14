// Runs as npm's "version" lifecycle script: after auto bumps package.json and
// before it commits, so the README's version badge lands in the same commit.
import { readFileSync, writeFileSync } from "node:fs"

const { version } = JSON.parse(readFileSync("package.json", "utf8"))
const readme = readFileSync("README.md", "utf8")
const badge = /badge\/version-v[0-9A-Za-z.+-]+?-081A40/
if (!badge.test(readme)) {
  console.error("README.md: version badge not found")
  process.exit(1)
}
writeFileSync(
  "README.md",
  readme.replace(
    badge,
    `badge/version-v${version.replaceAll("-", "--")}-081A40`,
  ),
)
console.log(`README.md: version badge set to v${version}`)
