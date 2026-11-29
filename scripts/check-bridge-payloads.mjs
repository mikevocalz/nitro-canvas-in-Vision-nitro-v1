#!/usr/bin/env node
// Fails when an Android legacy NativeModule hands a Kotlin/Java collection to
// the React Native bridge.
//
// Promise.resolve and Callback.invoke go through
// com.facebook.react.bridge.Arguments.fromJavaArgs, which accepts null,
// Boolean, Integer, Double, Float, String, WritableNativeMap and
// WritableNativeArray. A java.util.Map or List (what Kotlin's mapOf/listOf
// build) throws "Cannot convert argument of type class java.util.LinkedHashMap"
// when the promise settles, so JS sees a rejection instead of the value.
// Build payloads with Arguments.createMap() / Arguments.createArray().
//
// Usage: node scripts/check-bridge-payloads.mjs [dir ...]
// Default dir: android/src/main/java

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const dirs = process.argv.slice(2)
const roots = (dirs.length > 0 ? dirs : ['android/src/main/java']).map((d) =>
  resolve(ROOT, d)
)

const COLLECTIONS = [
  'mapOf',
  'mutableMapOf',
  'hashMapOf',
  'linkedMapOf',
  'sortedMapOf',
  'listOf',
  'mutableListOf',
  'arrayListOf',
  'arrayOf',
  'setOf',
  'HashMap',
  'LinkedHashMap',
  'TreeMap',
  'ArrayList',
  'LinkedList',
  'Collections\\.',
  'Map\\.of',
  'List\\.of',
]
// `<receiver>.resolve(<collection>` or `<receiver>.invoke(<collection>`,
// allowing whitespace/newlines between the paren and the constructor.
const pattern = new RegExp(
  String.raw`\.\s*(resolve|invoke)\s*\(\s*(?:new\s+)?(${COLLECTIONS.join('|')})\b`,
  'g'
)

function* sources(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) yield* sources(path)
    else if (/\.(kt|java)$/.test(name)) yield path
  }
}

const problems = []
for (const root of roots) {
  for (const file of sources(root)) {
    const text = readFileSync(file, 'utf8')
    for (const match of text.matchAll(pattern)) {
      const line = text.slice(0, match.index).split('\n').length
      problems.push(
        `${relative(ROOT, file)}:${line}: ${match[1]}(${match[2]}...) passes a java.util collection to the bridge; use Arguments.createMap()/createArray()`
      )
    }
  }
}

if (problems.length > 0) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log(`bridge payloads ok (${roots.map((r) => relative(ROOT, r)).join(', ')})`)
