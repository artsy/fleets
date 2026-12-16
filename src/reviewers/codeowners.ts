/**
 * A small CODEOWNERS reader: GitHub's rules, where the last matching line
 * wins. Pure: text in, owners out.
 */

export interface OwnerRule {
  pattern: string
  owners: string[]
  regex: RegExp
}

/** GitHub's CODEOWNERS pattern syntax (a gitignore subset) as a regex. */
export function patternToRegex(pattern: string): RegExp {
  let p = pattern
  const anchored = p.startsWith("/") || p.slice(0, -1).includes("/")
  if (p.startsWith("/")) p = p.slice(1)
  const dirOnly = p.endsWith("/")
  if (dirOnly) p = p.slice(0, -1)

  let re = ""
  for (let i = 0; i < p.length; i++) {
    const c = p[i]
    if (c === "*" && p[i + 1] === "*") {
      // "**/" matches any number of folders, a trailing "**" anything.
      if (p[i + 2] === "/") {
        re += "(?:.*/)?"
        i += 2
      } else {
        re += ".*"
        i += 1
      }
    } else if (c === "*") {
      re += "[^/]*"
    } else if (c === "?") {
      re += "[^/]"
    } else {
      re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&")
    }
  }
  const prefix = anchored ? "^" : "^(?:.*/)?"
  // A name matches the file itself or anything under a folder of that name,
  // but a trailing single * stays in its folder: docs/* skips docs/a/b.md.
  const lonelyStar = p.endsWith("*") && !p.endsWith("**")
  const suffix = dirOnly ? "/.*$" : lonelyStar ? "$" : "(?:/.*)?$"
  return new RegExp(prefix + re + suffix)
}

export function parseCodeowners(text: string): OwnerRule[] {
  const rules: OwnerRule[] = []
  for (const raw of text.split("\n")) {
    const line = raw.replace(/(^|\s)#.*$/, "").trim()
    if (!line) continue
    const [pattern, ...owners] = line.split(/\s+/)
    rules.push({ pattern, owners, regex: patternToRegex(pattern) })
  }
  return rules
}

/** Owners of one file: the last matching rule's, or none. */
export function ownersOf(rules: OwnerRule[], file: string): string[] {
  for (let i = rules.length - 1; i >= 0; i--) {
    if (rules[i].regex.test(file)) return rules[i].owners
  }
  return []
}
