// Reads `git diff -U0` on stdin. Prints one line per changed file that adds
// code instead of only removing it: "<file>\t<what was added>". A line that
// only lost an `export` keyword counts as removed. Used by
// check-removals-only.sh (fails on any) and remove.sh (puts those files back).
let input = ""
process.stdin
  .on("data", (d) => (input += d))
  .on("end", () => {
    const strip = (l) => l.replace(/\bexport\s+(default\s+)?/, "").trim()
    const problems = new Map()
    let file = ""
    let removed = []
    let added = []
    const flush = () => {
      const pool = removed.map(strip)
      for (const a of added) {
        const i = pool.indexOf(strip(a))
        if (a.trim() === "" || i !== -1) {
          if (i !== -1) pool.splice(i, 1)
        } else if (!problems.has(file))
          problems.set(file, `added "${a.trim().slice(0, 80)}"`)
      }
      removed = []
      added = []
    }
    // ---/+++ are file headers only between "diff --git" and the first "@@";
    // inside a hunk they are code ("--i", "++i").
    let inHunk = false
    for (const line of input.split("\n")) {
      const header = line.match(/^diff --git a\/.* b\/(.*)$/)
      if (header) {
        flush()
        file = header[1]
        inHunk = false
      } else if (line.startsWith("@@")) {
        flush()
        inHunk = true
      } else if (!inHunk) continue
      else if (line.startsWith("-")) removed.push(line.slice(1))
      else if (line.startsWith("+")) added.push(line.slice(1))
    }
    flush()
    for (const [f, why] of problems) console.log(`${f}\t${why}`)
  })
