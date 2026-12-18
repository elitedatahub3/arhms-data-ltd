// Writes public/version.json, the stamp the app compares against its own
// (NEXT_PUBLIC_BUILD_ID, see next.config.ts) to notice a newer version is live.
// Run before every build (package.json "prebuild").
import { writeFileSync } from 'node:fs'
import { buildId } from './build-id.mjs'

writeFileSync(new URL('../public/version.json', import.meta.url), JSON.stringify({ build: buildId }) + '\n')
console.log(`[version] ${buildId} -> public/version.json`)
