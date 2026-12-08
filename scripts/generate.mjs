#!/usr/bin/env node
// Entry point for scripts/generate.sh. See lib/generate.mjs.
import { main } from '../lib/generate.mjs';

process.exitCode = main(process.argv.slice(2));
