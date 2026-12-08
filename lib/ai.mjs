// The one AI adapter. Every AI call in the driver goes through write() (first
// draft and rewrites) or critique() (the AI prose checker).
//
// Providers:
//   claude  (default) runs `claude -p`, which uses the signed-in Claude
//           subscription. No API key is read or stored anywhere.
//   gemini  NOT BUILT. MCPS gives staff Gemini, so the end product will call it
//           here. To add it, write a function with the same shape as
//           runClaude (system prompt and user prompt in, model text out) that
//           runs the Gemini command-line tool on the user's own sign-in, and
//           add it to PROVIDERS. Pick it with MCPS_AI_PROVIDER=gemini.
//
// Test overrides (no AI call, no network):
//   MCPS_GENERATE_CMD  shell command that replaces every writing call. It gets
//                      the prompt on stdin and prints assignment JSON.
//   MCPS_CRITIC_CMD    shell command that replaces the critic. It gets the
//                      prompt on stdin and prints a JSON array of findings;
//                      [] means clean.
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';

const TIMEOUT_MS = Number(process.env.MCPS_AI_TIMEOUT_MS || 300000);

export class AIError extends Error {}

function runShell(cmd, input) {
  const r = spawnSync('bash', ['-c', cmd], { input, encoding: 'utf8', maxBuffer: 32 << 20, timeout: TIMEOUT_MS });
  if (r.error) throw new AIError(`${cmd}: ${r.error.message}`);
  if (r.status !== 0) throw new AIError(`${cmd} exited ${r.status}: ${(r.stderr || '').trim().slice(0, 500)}`);
  return r.stdout;
}

function runClaude(system, prompt) {
  const args = ['-p', '--system-prompt', system, '--tools', '', '--no-session-persistence', '--output-format', 'text'];
  if (process.env.MCPS_CLAUDE_MODEL) args.push('--model', process.env.MCPS_CLAUDE_MODEL);
  // Run from a temp folder so the session does not pick up this project's
  // skill and recurse into it.
  const r = spawnSync('claude', args, { input: prompt, encoding: 'utf8', cwd: tmpdir(), maxBuffer: 32 << 20, timeout: TIMEOUT_MS });
  if (r.error) {
    if (r.error.code === 'ENOENT') throw new AIError('the claude command was not found; install Claude Code and sign in, or set MCPS_GENERATE_CMD and MCPS_CRITIC_CMD');
    throw new AIError(`claude: ${r.error.message}`);
  }
  if (r.status !== 0) throw new AIError(`claude exited ${r.status}: ${((r.stderr || '') + (r.stdout || '')).trim().slice(0, 500)}`);
  return r.stdout;
}

function runGemini() {
  throw new AIError('the Gemini adapter is not built yet; see the note at the top of lib/ai.mjs');
}

const PROVIDERS = { claude: runClaude, gemini: runGemini };

function provider() {
  const name = process.env.MCPS_AI_PROVIDER || 'claude';
  const fn = PROVIDERS[name];
  if (!fn) throw new AIError(`unknown MCPS_AI_PROVIDER "${name}"; use claude`);
  return fn;
}

export function write(system, prompt) {
  if (process.env.MCPS_GENERATE_CMD) return runShell(process.env.MCPS_GENERATE_CMD, `${system}\n\n${prompt}`);
  return provider()(system, prompt);
}

export function critique(system, prompt) {
  if (process.env.MCPS_CRITIC_CMD) return runShell(process.env.MCPS_CRITIC_CMD, `${system}\n\n${prompt}`);
  return provider()(system, prompt);
}

// Pulls the first JSON value out of model text (which may carry a code fence
// or a stray line around it).
export function parseJson(text, want = 'object') {
  const t = String(text).replace(/^﻿/, '').trim();
  try {
    return JSON.parse(t);
  } catch {}
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) {
    try {
      return JSON.parse(fence[1]);
    } catch {}
  }
  const [open, close] = want === 'array' ? ['[', ']'] : ['{', '}'];
  const a = t.indexOf(open);
  const b = t.lastIndexOf(close);
  if (a !== -1 && b > a) {
    try {
      return JSON.parse(t.slice(a, b + 1));
    } catch {}
  }
  throw new AIError(`the AI reply was not JSON: ${t.slice(0, 200)}`);
}
