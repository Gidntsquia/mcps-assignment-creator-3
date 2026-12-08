// The one adapter every AI call goes through.
//
//   ask(kind, prompt, { system })   kind is 'write' (first draft and rewrites) or 'critic'
//
// Which AI answers:
//   1. MCPS_GENERATE_CMD (for kind 'write') or MCPS_CRITIC_CMD (for kind 'critic'):
//      a shell command that gets the prompt on stdin and prints the reply. Tests
//      use these so no AI is called.
//   2. Otherwise the adapter named by MCPS_AI (default "claude").
//
// Adapters:
//   claude  runs `claude -p` (Claude Code's print mode), which uses the Claude
//           subscription of whoever is logged in to the claude command. No API key.
//   gemini  NOT BUILT. This is the place for it. MCPS gives staff Gemini, so the
//           school version would run a Gemini command-line tool here the same way:
//           prompt on stdin (system text prepended), reply text on stdout, using
//           the teacher's own Google sign-in. Fill in geminiAdapter() and set
//           MCPS_AI=gemini; nothing else in the driver changes.
import { spawnSync } from 'node:child_process';

const TIMEOUT_MS = Number(process.env.MCPS_AI_TIMEOUT_MS || 600000);

function runShell(cmd, input) {
  const r = spawnSync('bash', ['-c', cmd], { input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: TIMEOUT_MS });
  if (r.error) throw new Error(`could not run "${cmd}": ${r.error.message}`);
  if (r.status !== 0) throw new Error(`"${cmd}" exited ${r.status}: ${(r.stderr || '').trim().slice(0, 500)}`);
  return r.stdout;
}

export function claudeAdapter(prompt, { system } = {}) {
  const args = [
    '-p',
    '--output-format', 'text',
    '--tools', '',
    '--setting-sources', '',
    '--strict-mcp-config',
    '--no-session-persistence',
  ];
  if (process.env.MCPS_CLAUDE_MODEL) args.push('--model', process.env.MCPS_CLAUDE_MODEL);
  if (system) args.push('--system-prompt', system);
  const r = spawnSync('claude', args, { input: prompt, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: TIMEOUT_MS });
  if (r.error) {
    if (r.error.code === 'ENOENT') throw new Error('the claude command was not found; install Claude Code and log in with your Claude subscription');
    throw new Error(`claude -p failed: ${r.error.message}`);
  }
  if (r.status !== 0) throw new Error(`claude -p exited ${r.status}: ${((r.stderr || '') + (r.stdout || '')).trim().slice(0, 500)}`);
  return r.stdout;
}

export function geminiAdapter() {
  throw new Error('the Gemini adapter is not built yet; see lib/ai.mjs for where it goes, or unset MCPS_AI to use claude');
}

export const ADAPTERS = { claude: claudeAdapter, gemini: geminiAdapter };

export function ask(kind, prompt, { system } = {}) {
  const override = kind === 'critic' ? process.env.MCPS_CRITIC_CMD : process.env.MCPS_GENERATE_CMD;
  if (override) return runShell(override, prompt);
  const name = process.env.MCPS_AI || 'claude';
  const adapter = ADAPTERS[name];
  if (!adapter) throw new Error(`unknown MCPS_AI "${name}"; use one of ${Object.keys(ADAPTERS).join(', ')}`);
  return adapter(prompt, { system });
}

// Pulls the first JSON value out of a reply, allowing a code fence or a
// stray line around it.
export function parseJson(text) {
  const t = String(text).trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '');
  try {
    return JSON.parse(t);
  } catch {
    const starts = [t.indexOf('{'), t.indexOf('[')].filter((i) => i >= 0);
    for (const start of starts.sort((a, b) => a - b)) {
      const end = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
      if (end > start) {
        try {
          return JSON.parse(t.slice(start, end + 1));
        } catch {}
      }
    }
    throw new Error(`the AI reply was not JSON: ${t.slice(0, 200)}`);
  }
}
