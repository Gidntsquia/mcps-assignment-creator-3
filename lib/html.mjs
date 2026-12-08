// Turns page blocks (lib/pages.mjs) into a printable HTML page: black on white,
// letter size, opened in a browser and saved as PDF with Print.
import { T } from './template.mjs';

const LETTERS = 'ABCDEFGH';

export function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const CSS = `
@page { size: letter; margin: 0.7in; }
* { box-sizing: border-box; }
html, body { background: #fff; color: #000; }
body { font-family: Arial, Helvetica, sans-serif; font-size: 12pt; line-height: 1.4; max-width: 7.5in; margin: 0.4in auto; padding: 0 0.2in; }
.page { break-before: page; page-break-before: always; }
.page:first-child { break-before: auto; page-break-before: auto; }
h1 { font-size: 18pt; margin: 0 0 0.15in; }
.subtitle { font-size: 14pt; font-weight: bold; margin: -0.1in 0 0.15in; }
h2 { font-size: 13pt; margin: 0.22in 0 0.06in; border-bottom: 1px solid #000; padding-bottom: 2px; break-after: avoid; page-break-after: avoid; }
p { margin: 0.05in 0; }
.nameline { display: flex; gap: 0.25in; margin: 0 0 0.18in; }
.nameline span { white-space: nowrap; }
.nameline .blank { display: inline-block; border-bottom: 1px solid #000; height: 1em; vertical-align: bottom; margin-left: 0.06in; }
.directions { margin: 0 0 0.15in; }
.hint { font-style: italic; }
.q { margin: 0.14in 0; break-inside: avoid; page-break-inside: avoid; }
.q .num { font-weight: bold; margin-right: 0.06in; }
.choices { list-style: none; margin: 0.05in 0 0 0.3in; padding: 0; }
.choices li { margin: 0.03in 0; }
.line { border-bottom: 1px solid #000; height: 0.34in; }
ul, ol { margin: 0.05in 0 0.05in 0.3in; padding-left: 0.2in; }
li { margin: 0.03in 0; }
table { border-collapse: collapse; width: 100%; margin: 0.08in 0; }
th, td { border: 1px solid #000; padding: 4px 6px; text-align: left; vertical-align: top; }
th { background: #fff; font-weight: bold; }
td.first { font-weight: bold; }
tr { break-inside: avoid; page-break-inside: avoid; }
tr.blank td { height: 0.38in; }
.box { border: 2px solid #000; padding: 0.08in 0.14in; margin: 0 0 0.15in; }
.box div { margin: 0.03in 0; }
.boxhead { font-weight: bold; margin: 0 0 0.04in; }
.answer { margin: 0.1in 0; break-inside: avoid; page-break-inside: avoid; }
.answer .prompt { color: #000; }
.label { font-weight: bold; margin-right: 0.06in; }
@media print { body { margin: 0; padding: 0; max-width: none; } }
`;

function lines(n) {
  return Array.from({ length: n }, () => '<div class="line"></div>').join('');
}

function block(b) {
  switch (b.kind) {
    case 'title':
      return `<h1>${esc(b.text)}</h1>`;
    case 'subtitle':
      return `<p class="subtitle">${esc(b.text)}</p>`;
    case 'nameline':
      return `<div class="nameline"><span>${esc(T.name)}:<span class="blank" style="width:2.8in"></span></span><span>${esc(T.date)}:<span class="blank" style="width:1.3in"></span></span><span>${esc(T.period)}:<span class="blank" style="width:0.7in"></span></span></div>`;
    case 'directions':
      return `<p class="directions">${esc(b.text)}</p>`;
    case 'hint':
      return `<p class="hint">${esc(b.text)}</p>`;
    case 'h2':
      return `<h2>${esc(b.text)}</h2>`;
    case 'p':
      return `<p>${b.label ? `<span class="label">${esc(b.label)}</span>` : ''}${esc(b.text)}</p>`;
    case 'list': {
      const tag = b.ordered ? 'ol' : 'ul';
      return `<${tag}>${b.items.map((x) => `<li>${esc(x)}</li>`).join('')}</${tag}>`;
    }
    case 'question': {
      const choices = b.choices
        ? `<ul class="choices">${b.choices.map((c, i) => `<li>${LETTERS[i]}. ${esc(c)}</li>`).join('')}</ul>`
        : '';
      return `<div class="q"><p><span class="num">${b.n}.</span>${esc(b.prompt)}</p>${choices}${lines(b.lines)}</div>`;
    }
    case 'lines':
      return lines(b.n);
    case 'answer':
      return `<div class="answer"><p><span class="num"><b>${b.n}.</b></span> <span class="prompt">${esc(b.prompt)}</span></p><p><span class="label">${esc(T.correct)}:</span>${b.letter ? `<b>${b.letter}.</b> ` : ''}${esc(b.text)}</p></div>`;
    case 'table': {
      const head = `<tr>${b.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>`;
      const rows = b.rows
        .map((r) => `<tr>${r.map((c, i) => `<td${b.firstCol && i === 0 ? ' class="first"' : ''}>${esc(c)}</td>`).join('')}</tr>`)
        .join('');
      const blank = Array.from({ length: b.blank || 0 }, () => `<tr class="blank">${b.head.map(() => '<td></td>').join('')}</tr>`).join('');
      return `<table><thead>${head}</thead><tbody>${rows}${blank}</tbody></table>`;
    }
    case 'box':
      // Label and value as one plain line, so the page text reads "Estimated time: 30 minutes".
      return `<div class="box"><p class="boxhead">${esc(T.teacherInfo)}</p>${b.rows.map(([k, v]) => `<div>${esc(k)} ${esc(v)}</div>`).join('')}</div>`;
    default:
      throw new Error(`unknown block kind ${b.kind}`);
  }
}

export function toHtml(title, blocks) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(title)}</title>
<style>${CSS}</style>
</head>
<body>
<main class="page">
${blocks.map(block).join('\n')}
</main>
</body>
</html>
`;
}
