// Turns page blocks (lib/pages.mjs) into a Word .docx: raw WordprocessingML in a
// zip written by lib/zip.mjs. Opens in Word and in Google Docs (File > Open > Upload).
import { zip } from './zip.mjs';
import { T } from './template.mjs';

const LETTERS = 'ABCDEFGH';
const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
// Letter paper, 0.7 inch margins, in twentieths of a point.
const PAGE_W = 12240;
const PAGE_H = 15840;
const MARGIN = 1008;
const TEXT_W = PAGE_W - 2 * MARGIN;

export function x(s) {
  return String(s)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function run(text, { bold = false, italic = false } = {}) {
  const rpr = bold || italic ? `<w:rPr>${bold ? '<w:b/>' : ''}${italic ? '<w:i/>' : ''}</w:rPr>` : '';
  return `<w:r>${rpr}<w:t xml:space="preserve">${x(text)}</w:t></w:r>`;
}

function para(runs, ppr = '') {
  return `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${runs}</w:p>`;
}

// A writing line: one tab filled with an underscore leader across the text width.
function line() {
  return para('<w:r><w:tab/></w:r>', `<w:tabs><w:tab w:val="right" w:leader="underscore" w:pos="${TEXT_W}"/></w:tabs><w:spacing w:before="200" w:after="0"/>`);
}

function nameline() {
  const stops = [5200, 8400, TEXT_W];
  const tabs = stops.map((p) => `<w:tab w:val="right" w:leader="underscore" w:pos="${p}"/>`).join('');
  const sep = '<w:r><w:tab/></w:r>';
  const runs = `${run(`${T.name}: `)}${sep}${run(`  ${T.date}: `)}${sep}${run(`  ${T.period}: `)}${sep}`;
  return para(runs, `<w:tabs>${tabs}</w:tabs><w:spacing w:after="240"/>`);
}

function table(b) {
  const cols = b.head.length;
  const colW = Math.floor(TEXT_W / cols);
  const border = (k) => `<w:${k} w:val="single" w:sz="6" w:space="0" w:color="000000"/>`;
  const borders = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('');
  const cell = (text, bold) =>
    `<w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/></w:tcPr>${para(text ? run(text, { bold }) : '', '<w:spacing w:before="40" w:after="40"/>')}</w:tc>`;
  const head = `<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>${b.head.map((h) => cell(h, true)).join('')}</w:tr>`;
  const rows = b.rows
    .map((r) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${r.map((c, i) => cell(c, b.firstCol && i === 0)).join('')}</w:tr>`)
    .join('');
  const blank = Array.from(
    { length: b.blank || 0 },
    () => `<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="520" w:hRule="atLeast"/></w:trPr>${b.head.map(() => cell('')).join('')}</w:tr>`,
  ).join('');
  const grid = Array.from({ length: cols }, () => `<w:gridCol w:w="${colW}"/>`).join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="${colW * cols}" w:type="dxa"/><w:tblBorders>${borders}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${head}${rows}${blank}</w:tbl>${para('', '<w:spacing w:after="0"/>')}`;
}

function block(b) {
  switch (b.kind) {
    case 'title':
      return para(run(b.text), '<w:pStyle w:val="Title"/>');
    case 'subtitle':
      return para(run(b.text, { bold: true }), '<w:pStyle w:val="Subtitle"/>');
    case 'nameline':
      return nameline();
    case 'directions':
      return para(run(b.text), '<w:spacing w:after="200"/>');
    case 'hint':
      return para(run(b.text, { italic: true }));
    case 'h2':
      return para(run(b.text), '<w:pStyle w:val="Heading2"/>');
    case 'p':
      return para(`${b.label ? run(`${b.label} `, { bold: true }) : ''}${run(b.text)}`);
    case 'list':
      return b.items.map((it) => para(run(it), `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${b.ordered ? 1 : 2}"/></w:numPr>`)).join('');
    case 'question': {
      let out = para(`${run(`${b.n}. `, { bold: true })}${run(b.prompt)}`, '<w:keepNext/><w:spacing w:before="200"/>');
      if (b.choices) {
        out += b.choices
          .map((c, i) => para(run(`${LETTERS[i]}. ${c}`), `<w:keepNext/><w:spacing w:after="40"/><w:ind w:left="540"/>`))
          .join('');
      }
      for (let i = 0; i < b.lines; i++) out += line();
      return out;
    }
    case 'lines':
      return Array.from({ length: b.n }, line).join('');
    case 'answer':
      return (
        para(`${run(`${b.n}. `, { bold: true })}${run(b.prompt)}`, '<w:keepNext/><w:spacing w:before="160" w:after="40"/>') +
        para(`${run(`${T.correct}: `, { bold: true })}${b.letter ? run(`${b.letter}. `, { bold: true }) : ''}${run(b.text)}`, '<w:ind w:left="360"/>')
      );
    case 'table':
      return table(b);
    case 'box': {
      const bdr = ['top', 'left', 'bottom', 'right']
        .map((k) => `<w:${k} w:val="single" w:sz="12" w:space="6" w:color="000000"/>`)
        .join('');
      return (
        [[T.teacherInfo, null], ...b.rows]
          .map(([k, v]) => para(v === null ? run(k, { bold: true }) : run(`${k} ${v}`), `<w:pBdr>${bdr}</w:pBdr><w:spacing w:after="0"/><w:ind w:left="120" w:right="120"/>`))
          .join('') + para('', '<w:spacing w:after="120"/>')
      );
    }
    default:
      throw new Error(`unknown block kind ${b.kind}`);
  }
}

function documentXml(blocks) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W_NS}" xmlns:r="${R_NS}"><w:body>${blocks.map(block).join('')}<w:sectPr><w:pgSz w:w="${PAGE_W}" w:h="${PAGE_H}"/><w:pgMar w:top="${MARGIN}" w:right="${MARGIN}" w:bottom="${MARGIN}" w:left="${MARGIN}" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="${W_NS}">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:color w:val="000000"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="200"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/><w:szCs w:val="36"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="200"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="000000"/></w:pBdr><w:spacing w:before="280" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:style>
</w:styles>`;

const NUMBERING = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="${W_NS}">
<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>
<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl></w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
<w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>`;

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;

const RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;

const DOC_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>`;

function coreXml(title) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${x(title)}</dc:title></cp:coreProperties>`;
}

export function toDocx(title, blocks) {
  return zip([
    { name: '[Content_Types].xml', data: CONTENT_TYPES },
    { name: '_rels/.rels', data: RELS },
    { name: 'docProps/core.xml', data: coreXml(title) },
    { name: 'word/document.xml', data: documentXml(blocks) },
    { name: 'word/styles.xml', data: STYLES },
    { name: 'word/numbering.xml', data: NUMBERING },
    { name: 'word/_rels/document.xml.rels', data: DOC_RELS },
  ]);
}
