import { writeFileSync, mkdirSync } from 'node:fs'
import { teamsPackage } from './manifest.js'
mkdirSync('out', { recursive: true })
writeFileSync('out/Relay-Teams.zip', teamsPackage(process.env))
console.log('out/Relay-Teams.zip')
