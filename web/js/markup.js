/* Small prose formatter. Code is a literal token, never parsed as emphasis. */
export function formatProse(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/```(?:[a-z]+)?\n([\s\S]*?)```|`([^`\n]+)`|\*\*([^*]+)\*\*/g,
      (_, block, inline, bold) => block !== undefined ? `<pre>${block}</pre>`
        : inline !== undefined ? `<code>${inline}</code>`
          : `<b style="color:var(--gold-hi)">${bold}</b>`);
}

/** Statements are written hard-wrapped at eighty columns. A wrapped line of
 *  prose is one line; indented code, lists, tables and fences keep theirs. */
export function reflow(text) {
  const out = []; let fence = false, open = false;
  for (const line of String(text ?? '').split('\n')) {
    if (/^\s*```/.test(line)) { fence = !fence; open = false; out.push(line); continue; }
    const prose = !fence && line.trim() !== '' && !/^(\s|[-*•>|#]\s|\d+[.)]\s|\|)/.test(line);
    if (prose && open) out[out.length - 1] = `${out[out.length - 1].trimEnd()} ${line}`; else out.push(line);
    open = !fence && (prose || (open && prose));
  }
  return out.join('\n');
}
