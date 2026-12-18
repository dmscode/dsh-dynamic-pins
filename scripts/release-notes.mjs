#!/usr/bin/env node
// Prints one CHANGELOG section so GitHub Release notes stay in sync with the
// repository instead of being retyped inside the workflow.
import { readFileSync } from 'node:fs'

const PACKAGE = 'dsh-dynamic-pins'
const version = process.argv[2]
if (!version) {
  console.error('usage: node scripts/release-notes.mjs <version>')
  process.exit(1)
}

const changelog = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8')

function printRelease(section) {
  console.log(
    [
      section,
      '',
      '---',
      '',
      `安装：\`dsh plugin add ${PACKAGE}@${version}\``,
      '',
      `发布包：[npm · ${PACKAGE}@${version}](https://www.npmjs.com/package/${PACKAGE}/v/${version})`,
    ].join('\n'),
  )
}

// Match the exact heading, not a prefix of another version such as 1.3.20.
const escapedVersion = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const headingMatch = new RegExp(`^## ${escapedVersion}(?=\\s|$)`, 'm').exec(changelog)

// A release whose CHANGELOG entry was forgotten still gets a usable body rather
// than an empty one — the workflow must not fail on a missing note.
if (!headingMatch) {
  printRelease(`## ${version}\n\n本次发布未在 CHANGELOG.md 中记录条目。`)
  process.exit(0)
}

const headingEnd = changelog.indexOf('\n', headingMatch.index)
const heading = changelog.slice(headingMatch.index, headingEnd === -1 ? changelog.length : headingEnd)
const rest = changelog.slice(headingEnd === -1 ? changelog.length : headingEnd + 1)
const nextHeading = rest.search(/^## /m)
const body = (nextHeading === -1 ? rest : rest.slice(0, nextHeading)).trim()
printRelease([heading, '', body].join('\n'))
