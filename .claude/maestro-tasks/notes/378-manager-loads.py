#!/usr/bin/env python3
# Read-only: scans Claude Code transcripts for maestro-manager skill loads and prints
# what came right before each one. Writes nothing except the report file named below.
import glob, json, os, re, sys, collections

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '378-manager-loads-report.txt')
PHRASES = {
    'channel MCP instructions ("handle it with the maestro-manager skill")': 'handle it with the maestro-manager skill',
    "maestro-epic.cjs (maestro-manager skill's closed-manager section)": "maestro-manager skill's",
    'maestro-task-status.cjs ("escalation command is in the maestro-manager skill")': 'escalation command is in the maestro-manager skill',
    'epic channel event (<channel source="epic")': '<channel source="epic"',
    'manager message line': '[manager message]',
    'typed /maestro-manager command': '<command-name>/maestro',
    'compaction summary': 'This session is being continued',
}

def text_of(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for b in content:
            if not isinstance(b, dict):
                continue
            t = b.get('type')
            if t == 'text':
                parts.append(b.get('text', ''))
            elif t == 'tool_result':
                parts.append(text_of(b.get('content')))
            elif t == 'tool_use':
                parts.append('[tool_use ' + b.get('name', '') + '] ' + json.dumps(b.get('input', {}))[:300])
        return '\n'.join(parts)
    return ''

def is_load(block):
    if not isinstance(block, dict) or block.get('type') != 'tool_use':
        return False
    inp = block.get('input', {}) or {}
    if block.get('name') == 'Skill':
        return 'maestro-manager' in str(inp.get('skill', ''))
    # REPL-wrapped call: tools.Skill({skill: "maestro:maestro-manager"}) in the script's code
    code = inp.get('code') if isinstance(inp, dict) else None
    return isinstance(code, str) and re.search(r"Skill\(\s*\{\s*skill:\s*['\"](maestro:)?maestro-manager['\"]", code) is not None

lines_out = []
tally = collections.Counter()
per_session = []
for f in sorted(glob.glob(os.path.expanduser('~/.claude/projects/*/*.jsonl'))):
    loads = []
    compactions = 0
    prev_user = ''
    prev_asst = ''
    try:
        fh = open(f, encoding='utf-8', errors='replace')
    except OSError:
        continue
    with fh:
        for raw in fh:
            try:
                e = json.loads(raw)
            except ValueError:
                continue
            if e.get('type') == 'system' and e.get('subtype') == 'compact_boundary':
                compactions += 1
            msg = e.get('message') or {}
            content = msg.get('content')
            if e.get('type') == 'user':
                t = text_of(content)
                if t.strip():
                    prev_user = t
                continue
            if e.get('type') != 'assistant' or not isinstance(content, list):
                continue
            for b in content:
                if isinstance(b, dict) and b.get('type') == 'text' and b.get('text', '').strip():
                    prev_asst = b['text']
                if is_load(b):
                    loads.append((compactions, prev_user, prev_asst))
    if len(loads) < 2:
        continue
    per_session.append((f, len(loads), compactions))
    lines_out.append('=' * 100)
    lines_out.append(f'{f}\n  loads={len(loads)} compactions={compactions}')
    for i, (c, pu, pa) in enumerate(loads, 1):
        hits = [k for k, p in PHRASES.items() if p in pu]
        for k in hits:
            tally[k] += 1
        if not hits:
            tally['(no known phrase in the preceding user/tool text)'] += 1
        lines_out.append(f'--- load {i} (after {c} compactions) phrases: {hits or "none"}')
        lines_out.append('  preceding user/tool text (last 700 chars): ' + pu[-700:].replace('\n', ' | '))
        lines_out.append('  preceding assistant text (last 400 chars): ' + pa[-400:].replace('\n', ' | '))

summary = ['SESSIONS WITH 2+ maestro-manager LOADS:']
summary += [f'  {n:3d} loads, {c} compactions  {f}' for f, n, c in per_session]
summary.append('PHRASE TALLY (in the user/tool text right before a load):')
summary += [f'  {n:4d}  {k}' for k, n in tally.most_common()]
with open(OUT, 'w', encoding='utf-8') as o:
    o.write('\n'.join(summary + [''] + lines_out) + '\n')
print('\n'.join(summary))
print('Full report: ' + OUT)
