import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  ImageRun,
  LineRuleType,
  NumberFormat,
  PageBreak,
  PageNumber,
  Packer,
  Paragraph,
  SectionType,
  Table,
  TableCell,
  TableLayoutType,
  TableOfContents,
  TableRow,
  Tab,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import { imageSize } from 'image-size';
import { estimatePageNumbers } from 'docx/layout';

const FONT = 'Times New Roman';
const BODY_SIZE = 24; // 12pt in half-points
const HEADING_SIZE = 28; // 14pt
const CAPTION_SIZE = 22; // 11pt

const MARGIN_LEFT_CM = 4.0;
const MARGIN_TOP_CM = 4.0;
const MARGIN_RIGHT_CM = 3.0;
const MARGIN_BOTTOM_CM = 3.0;
const TEXT_WIDTH_CM = 21.0 - MARGIN_LEFT_CM - MARGIN_RIGHT_CM;

const TWIP_PER_CM = 566.929;
const cm = (value: number) => Math.round(value * TWIP_PER_CM);
const pt = (value: number) => Math.round(value * 20);
const PX_PER_CM = 96 / 2.54;

type ImagePayload = {
  data: Uint8Array;
  type: 'png' | 'jpg' | 'gif' | 'bmp';
  width: number;
  height: number;
};

type AnyRecord = Record<string, any>;

/* ── Sanitizers & normalization ─────────────────────────────── */

function sanitizeInlineText(value: any): string {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) {
    return value
      .map((item) => sanitizeInlineText(item))
      .filter(Boolean)
      .join('\n\n');
  }
  let text = String(value);
  text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  text = text.replace(/[ \t]+/g, ' ');
  text = text.replace(/\n{3,}/g, '\n\n');
  return text.trim();
}

function paragraphBlocks(value: any): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => paragraphBlocks(item));
  }
  const text = sanitizeInlineText(value);
  if (!text) return [];
  return text
    .split(/\n{2,}/)
    .map((block) => block.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean);
}

function toBool(value: any): boolean {
  if (typeof value === 'boolean') return value;
  return ['1', 'true', 'yes', 'ya', 'on'].includes(String(value).trim().toLowerCase());
}

function coerceDictList(items: any): AnyRecord[] {
  if (!Array.isArray(items)) return [];
  return items.filter((item) => item && typeof item === 'object' && !Array.isArray(item));
}

function normalizeListWrapper(content: AnyRecord) {
  return {
    type: 'list',
    style: sanitizeInlineText(content.style || '1') || '1',
    mode: sanitizeInlineText(content.mode || '') || 'simple',
    items: Array.isArray(content.items)
      ? content.items
          .map((item: AnyRecord) => normalizeNestedListItem(item))
          .filter(Boolean)
      : [],
  };
}

function normalizeNestedListItem(item: AnyRecord) {
  if (!item || typeof item !== 'object') return null;
  return {
    type: sanitizeInlineText(item.type || 'simple').toLowerCase(),
    judul: sanitizeInlineText(item.judul || ''),
    teks: sanitizeInlineText(item.teks || ''),
    label: sanitizeInlineText(item.label || ''),
    gambar_items: Array.isArray(item.gambar_items)
      ? item.gambar_items
          .filter((image: AnyRecord) => image && typeof image === 'object')
          .map((image: AnyRecord) => ({
            type: 'gambar',
            imgId: sanitizeInlineText(image.imgId || ''),
            data: image.data || image.image || image.src || null,
            caption: sanitizeInlineText(image.caption || ''),
          }))
          .filter((image: AnyRecord) => image.data || image.imgId)
      : [],
    anak: Array.isArray(item.anak)
      ? item.anak.map((nested: AnyRecord) => normalizeListWrapper(nested)).filter(Boolean)
      : [],
  };
}

function normalizeContent(content: AnyRecord) {
  if (!content || typeof content !== 'object') return null;
  const type = sanitizeInlineText(content.type || 'paragraf').toLowerCase();
  if (type === 'list') return normalizeListWrapper(content);

  const normalized: AnyRecord = {
    type,
    teks: sanitizeInlineText(content.teks || ''),
    judul: sanitizeInlineText(content.judul || ''),
    caption: sanitizeInlineText(content.caption || ''),
    data: content.data || content.image || content.src || null,
    level: Number(content.level ?? 3) || 3,
  };
  if (type === 'tabel') {
    normalized.headers = Array.isArray(content.headers)
      ? content.headers.map((header: any) => sanitizeInlineText(header))
      : [];
    normalized.rows = Array.isArray(content.rows)
      ? content.rows
          .filter((row: any) => Array.isArray(row))
          .map((row: any[]) => row.map((cell: any) => sanitizeInlineText(cell)))
      : [];
  }
  return normalized;
}

function joinJabatanValue(value: any): string {
  if (Array.isArray(value)) {
    const roles = value.map((role) => sanitizeInlineText(role)).filter(Boolean);
    if (roles.length <= 1) return roles[0] || '';
    if (roles.length === 2) return `${roles[0]} dan ${roles[1]}`;
    return `${roles.slice(0, -1).join(', ')}, dan ${roles[roles.length - 1]}`;
  }
  return sanitizeInlineText(value || '');
}

function normalizeData(data: AnyRecord): AnyRecord {
  const normalized: AnyRecord = { ...(data || {}) };

  const simpleFields = [
    'nama_lengkap',
    'nis_nim',
    'kelas_jurusan',
    'nama_sekolah',
    'nama_instansi',
    'nama_pembimbing_lapangan',
    'nama_pembimbing_sekolah',
    'nama_kepala_sekolah',
    'kota_ttd',
    'tahun_ajaran',
    'cover_image_path',
    'cover_image_base64',
    'motto',
    'tanggal_mulai',
    'tanggal_selesai',
  ];
  for (const field of simpleFields) {
    normalized[field] = sanitizeInlineText(normalized[field] ?? '');
  }

  for (const field of ['buat_cover', 'buat_daftar_isi', 'buat_tanda_tangan']) {
    normalized[field] = toBool(normalized[field]);
  }

  const rawKp = normalized.kata_pengantar && typeof normalized.kata_pengantar === 'object'
    ? normalized.kata_pengantar
    : {};
  const kataPengantar: AnyRecord = {
    ...rawKp,
    judul: sanitizeInlineText(rawKp.judul || ''),
    kata_pembuka: rawKp.kata_pembuka ?? '',
    kata_penutup: rawKp.kata_penutup ?? '',
    kota_tanggal: sanitizeInlineText(rawKp.kota_tanggal || ''),
    nama_penulis: sanitizeInlineText(rawKp.nama_penulis || ''),
    ucapan_terima: coerceDictList(rawKp.ucapan_terima).map((item) => ({
      nama: sanitizeInlineText(item.nama || ''),
      jabatan: joinJabatanValue(item.jabatan ?? item.jabatan_list),
    })),
  };
  const hasKpContent = Boolean(
    sanitizeInlineText(kataPengantar.kata_pembuka) ||
      sanitizeInlineText(kataPengantar.kata_penutup) ||
      kataPengantar.kota_tanggal ||
      kataPengantar.nama_penulis ||
      kataPengantar.ucapan_terima.length
  );
  kataPengantar.judul = kataPengantar.judul || (hasKpContent ? 'KATA PENGANTAR' : '');
  normalized.kata_pengantar = kataPengantar;

  normalized.rujukan = coerceDictList(normalized.rujukan)
    .map((item) => ({ teks: sanitizeInlineText(item.teks || '') }))
    .filter((item) => item.teks);

  normalized.lampiran = coerceDictList(normalized.lampiran).map((item) => ({
    judul: sanitizeInlineText(item.judul || ''),
    teks: sanitizeInlineText(item.teks || ''),
    data: item.data || item.image || item.gambar || null,
  }));

  normalized.pengesahan = coerceDictList(normalized.pengesahan).map((item) => ({
    judul: sanitizeInlineText(item.judul || 'LEMBAR PENGESAHAN'),
    jenis_laporan: sanitizeInlineText(item.jenis_laporan || 'LAPORAN PRAKERIN'),
    nama_pt: sanitizeInlineText(item.nama_pt || normalized.nama_instansi),
    tujuan: sanitizeInlineText(item.tujuan || ''),
    nama_penyusun: sanitizeInlineText(item.nama_penyusun || normalized.nama_lengkap),
    nis: sanitizeInlineText(item.nis || normalized.nis_nim),
    kelas: sanitizeInlineText(item.kelas || normalized.kelas_jurusan),
    tahun_pelajaran: sanitizeInlineText(item.tahun_pelajaran || normalized.tahun_ajaran),
    tanggal: sanitizeInlineText(item.tanggal || ''),
    penandatangan: coerceDictList(item.penandatangan),
  }));

  normalized.isi_laporan = coerceDictList(normalized.isi_laporan).map((bab) => ({
    judul_bab: sanitizeInlineText(bab.judul_bab || ''),
    subs: coerceDictList(bab.subs).map((sub) => ({
      judul_sub: sanitizeInlineText(sub.judul_sub || ''),
      label_sub: sub.label_sub !== undefined ? sanitizeInlineText(sub.label_sub) : undefined,
      style_sub: sub.style_sub !== undefined ? sanitizeInlineText(sub.style_sub) : undefined,
      contents: Array.isArray(sub.contents)
        ? sub.contents.map((content: AnyRecord) => normalizeContent(content)).filter(Boolean)
        : [],
    })),
  }));

  if (!normalized.tahun_ajaran) {
    const year = new Date().getFullYear();
    normalized.tahun_ajaran = `${year}/${year + 1}`;
  }

  return normalized;
}

/* ── Text helpers ───────────────────────────────────────────── */

function toRoman(number: number): string {
  const pairs: [number, string][] = [
    [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
    [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let current = Math.max(number, 1);
  let result = '';
  for (const [value, symbol] of pairs) {
    while (current >= value) {
      result += symbol;
      current -= value;
    }
  }
  return result;
}

function listLabel(style: string, number: number): string {
  switch (style) {
    case '1': return `${number}.`;
    case 'a': return `${String.fromCharCode(96 + number)}.`;
    case 'A': return `${String.fromCharCode(64 + number)}.`;
    case 'i': return `${toRoman(number).toLowerCase()}.`;
    case 'I': return `${toRoman(number)}.`;
    case 'bullet': return '•';
    case 'none': return '';
    default: return `${number}.`;
  }
}

function splitBabTitle(judulBab: string, index: number): [string, string] {
  const title = sanitizeInlineText(judulBab);
  if (title.includes(' - ')) {
    const [left, ...rest] = title.split(' - ');
    return [left.trim().toUpperCase(), rest.join(' - ').trim().toUpperCase()];
  }
  const upper = title.toUpperCase();
  if (upper.startsWith('BAB ')) {
    const parts = title.split(/\s+/);
    if (parts.length >= 2) {
      const label = parts.slice(0, 2).join(' ').toUpperCase();
      const body = parts.length > 2 ? parts.slice(2).join(' ').toUpperCase() : '';
      return [label, body];
    }
  }
  const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  const label = `BAB ${index - 1 < roman.length ? roman[index - 1] : index}`;
  return [label, upper];
}

function stripDuplicatePrefix(text: string): string {
  let value = sanitizeInlineText(text);
  value = value.replace(/\.\./g, '.');
  const parts = value.split(/\s+/);
  if (
    parts.length >= 2 &&
    parts[0].replace(/\.$/, '').toLowerCase() === parts[1].replace(/\.$/, '').toLowerCase()
  ) {
    return [parts[0], ...parts.slice(2)].join(' ');
  }
  return value;
}

function ensureAlphaPrefix(text: string, index: number): string {
  const value = stripDuplicatePrefix(text);
  if (!value) return `${String.fromCharCode(64 + index)}.`;
  const first = value.split(/\s+/)[0];
  const bare = first.replace(/\.$/, '');
  if (['•', '-', '–', '—'].includes(first)) return value;
  if (/^(?:\(?[0-9]+(?:[.)][0-9]+)*[.)]?|[A-Za-z][.)])$/.test(first)) return value;
  if (bare.length === 1 && /[a-zA-Z]/.test(bare)) return value;
  return `${String.fromCharCode(64 + index)}. ${value}`;
}

/* ── Images ─────────────────────────────────────────────────── */

async function prepareImage(source: any): Promise<ImagePayload | null> {
  if (!source || typeof source !== 'string') return null;

  let buffer: Buffer;
  try {
    const trimmed = source.trim();
    if (trimmed.startsWith('data:image')) {
      const payload = trimmed.split(',', 2)[1];
      if (!payload) return null;
      buffer = Buffer.from(payload, 'base64');
    } else if (/^[A-Za-z0-9+/=\s]+$/.test(trimmed)) {
      buffer = Buffer.from(trimmed.replace(/\s+/g, ''), 'base64');
    } else {
      return null;
    }
  } catch {
    return null;
  }

  try {
    let dimensions = imageSize(buffer);
    let type = String(dimensions.type || '').toLowerCase();
    if (type === 'jpeg') type = 'jpg';

    if (type === 'webp') {
      const sharpModule: any = await import('sharp');
      const sharp = sharpModule.default ?? sharpModule;
      buffer = await sharp(buffer).png().toBuffer();
      dimensions = imageSize(buffer);
      type = 'png';
    }

    if (!['png', 'jpg', 'gif', 'bmp'].includes(type)) return null;
    if (!dimensions.width || !dimensions.height) return null;

    return {
      data: new Uint8Array(buffer),
      type: type as ImagePayload['type'],
      width: dimensions.width,
      height: dimensions.height,
    };
  } catch {
    return null;
  }
}

function fitDimensions(origW: number, origH: number, maxWcm: number, maxHcm: number) {
  const ratio = Math.min((maxWcm * PX_PER_CM) / origW, (maxHcm * PX_PER_CM) / origH, 1);
  const finalRatio = Math.min(ratio, 1);
  return {
    width: Math.max(1, Math.round(origW * finalRatio)),
    height: Math.max(1, Math.round(origH * finalRatio)),
  };
}

function imageRun(img: ImagePayload, maxWcm: number, maxHcm: number) {
  const { width, height } = fitDimensions(img.width, img.height, maxWcm, maxHcm);
  return new ImageRun({
    type: img.type,
    data: img.data,
    transformation: { width, height },
  });
}

async function buildImageParagraph(source: any, maxWcm: number, maxHcm: number): Promise<Paragraph | null> {
  const img = await prepareImage(source);
  if (!img) return null;
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 0, after: 0, line: 240, lineRule: LineRuleType.AUTO },
    indent: { firstLine: 0, left: 0, right: 0 },
    children: [imageRun(img, maxWcm, maxHcm)],
  });
}

/* ── Paragraph builders ─────────────────────────────────────── */

function textRun(text: string, opts: { bold?: boolean; italic?: boolean; size?: number } = {}) {
  return new TextRun({
    text,
    font: FONT,
    size: opts.size ?? BODY_SIZE,
    bold: opts.bold ?? false,
    italics: opts.italic ?? false,
    color: '000000',
  });
}

function multilineRun(text: string, opts: { bold?: boolean; size?: number } = {}) {
  const lines = String(text).split('\n');
  if (lines.length === 1) return textRun(text, opts);
  return lines.map(
    (line, index) =>
      new TextRun({
        text: line,
        font: FONT,
        size: opts.size ?? BODY_SIZE,
        bold: opts.bold ?? false,
        color: '000000',
        break: index > 0 ? 1 : undefined,
      })
  );
}

function bodyParagraph(text: string) {
  return new Paragraph({
    alignment: text.length < 85 ? AlignmentType.LEFT : AlignmentType.JUSTIFIED,
    spacing: { before: 0, after: 0, line: 360, lineRule: LineRuleType.AUTO },
    indent: { left: 0, right: 0, firstLine: cm(1.27) },
    keepLines: true,
    children: [textRun(text)],
  });
}

function centeredLine(
  text: string,
  opts: { bold?: boolean; size?: number; before?: number; after?: number; line?: number } = {}
) {
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: {
      before: pt(opts.before ?? 0),
      after: pt(opts.after ?? 0),
      line: opts.line ?? 360,
      lineRule: LineRuleType.AUTO,
    },
    indent: { left: 0, right: 0, firstLine: 0 },
    keepLines: true,
    children: [textRun(text, { bold: opts.bold, size: opts.size })],
  });
}

const HEADING_LEVELS: Record<number, (typeof HeadingLevel)[keyof typeof HeadingLevel]> = {
  1: HeadingLevel.HEADING_1,
  2: HeadingLevel.HEADING_2,
  3: HeadingLevel.HEADING_3,
  4: HeadingLevel.HEADING_4,
};

function headingParagraph(text: string, level = 1) {
  const lvl = Math.max(1, Math.min(4, Number(level) || 1));
  const props: AnyRecord = {
    heading: HEADING_LEVELS[lvl] ?? HeadingLevel.HEADING_1,
    keepNext: true,
    keepLines: true,
    alignment: lvl === 1 ? AlignmentType.CENTER : AlignmentType.LEFT,
    indent: { left: lvl >= 3 ? cm(lvl === 3 ? 1.0 : 1.5) : 0, right: 0, firstLine: 0 },
    spacing: {
      before: pt(lvl === 1 ? 0 : lvl === 2 ? 12 : lvl === 3 ? 6 : 4),
      after: pt(lvl === 1 ? 12 : lvl === 2 ? 6 : lvl === 3 ? 4 : 2),
      line: 360,
      lineRule: LineRuleType.AUTO,
    },
  };
  const runs = lvl === 1 ? multilineRun(text.trim(), { bold: true, size: HEADING_SIZE }) : multilineRun(text.trim(), { bold: true, size: BODY_SIZE });
  return new Paragraph({ ...props, children: Array.isArray(runs) ? runs : [runs] });
}

function listParagraph(label: string, title: string, text: string, level: number, asHeading = false) {
  const runs: TextRun[] = [];
  if (label) runs.push(textRun(`${label} `, { bold: true }));
  if (title) runs.push(textRun(`${title} `, { bold: true }));
  if (text) runs.push(textRun(text));

  const props: AnyRecord = {
    alignment: AlignmentType.LEFT,
    spacing: { before: 0, after: 0, line: 360, lineRule: LineRuleType.AUTO },
    indent: { left: cm(1.27 + level * 0.9), right: 0, hanging: cm(0.75) },
    keepLines: true,
  };
  if (asHeading) {
    props.heading = HeadingLevel.HEADING_3;
    props.keepNext = true;
    props.spacing = { before: pt(6), after: pt(4), line: 360, lineRule: LineRuleType.AUTO };
  }
  return new Paragraph({ ...props, children: runs });
}

function captionParagraph(text: string) {
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: pt(3), after: pt(6), line: 240, lineRule: LineRuleType.AUTO },
    indent: { left: 0, right: 0, firstLine: 0 },
    children: [textRun(text.trim(), { italic: true, size: CAPTION_SIZE })],
  });
}

function pageBreakParagraph() {
  return new Paragraph({ children: [new PageBreak()] });
}

function referenceParagraph(text: string) {
  return new Paragraph({
    alignment: AlignmentType.JUSTIFIED,
    spacing: { before: 0, after: pt(6), line: 360, lineRule: LineRuleType.AUTO },
    indent: { left: cm(1.27), right: 0, hanging: cm(1.27) },
    children: [textRun(text)],
  });
}

/* ── Signature / approval page ──────────────────────────────── */

function normalizeSigner(signer: AnyRecord) {
  return {
    jabatan: sanitizeInlineText(signer.jabatan || 'Pihak Terkait'),
    nama: sanitizeInlineText(signer.nama || '_______________'),
    image: signer.image || null,
  };
}

function fallbackSigners(defaults: AnyRecord) {
  return [
    {
      jabatan: 'Kepala Program Keahlian',
      nama: sanitizeInlineText(defaults.nama_pembimbing_lapangan || '_______________'),
      image: null,
    },
    {
      jabatan: 'Pembimbing',
      nama: sanitizeInlineText(defaults.nama_pembimbing_sekolah || '_______________'),
      image: null,
    },
    {
      jabatan: 'Kepala Sekolah',
      nama: sanitizeInlineText(defaults.nama_kepala_sekolah || '_______________'),
      image: null,
    },
  ];
}

function signatureHeadingLines(signer: { jabatan: string }, defaults: AnyRecord) {
  const jabatan = signer.jabatan.trim();
  if (jabatan.toLowerCase() === 'kepala sekolah') {
    const schoolName = sanitizeInlineText(defaults.nama_sekolah || 'Sekolah');
    return ['Mengetahui,', `Kepala ${schoolName}`];
  }
  return [jabatan];
}

async function signatureBlockParagraphs(signer: AnyRecord, defaults: AnyRecord): Promise<Paragraph[]> {
  const out: Paragraph[] = [];
  const lines = signatureHeadingLines(signer, defaults);

  out.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: pt(6), line: 360, lineRule: LineRuleType.AUTO },
      indent: { left: 0, right: 0, firstLine: 0 },
      keepNext: true,
      keepLines: true,
      children: [textRun(lines[0])],
    })
  );

  for (const line of lines.slice(1)) {
    out.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: pt(4), line: 360, lineRule: LineRuleType.AUTO },
        indent: { left: 0, right: 0, firstLine: 0 },
        keepNext: true,
        keepLines: true,
        children: [textRun(line)],
      })
    );
  }

  const img = await prepareImage(signer.image);
  if (img) {
    out.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: pt(18), after: pt(18), line: 360, lineRule: LineRuleType.AUTO },
        indent: { left: 0, right: 0, firstLine: 0 },
        children: [imageRun(img, 4.2, 3.2)],
      })
    );
  } else {
    out.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: pt(18), after: pt(18), line: 360, lineRule: LineRuleType.AUTO },
        indent: { left: 0, right: 0, firstLine: 0 },
        children: [textRun(' ')],
      })
    );
  }

  for (let i = 0; i < 3; i++) {
    out.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: pt(14), line: 360, lineRule: LineRuleType.AUTO },
        indent: { left: 0, right: 0, firstLine: 0 },
        children: [textRun(' ')],
      })
    );
  }

  out.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 0, line: 360, lineRule: LineRuleType.AUTO },
      indent: { left: 0, right: 0, firstLine: 0 },
      keepLines: true,
      children: [textRun(signer.nama, { bold: true })],
    })
  );

  return out;
}

async function buildSignatureTable(signersRaw: AnyRecord[], defaults: AnyRecord): Promise<Table> {
  const normalized = signersRaw
    .filter((item) => item && typeof item === 'object')
    .map((item) => normalizeSigner(item));
  const signers = normalized.length ? normalized : fallbackSigners(defaults);

  const topLeft = signers[0] ?? null;
  const topRight = signers[1] ?? null;
  const bottomCenter = signers[2] ?? null;

  const cellWidth = cm(7.0);
  const widthProps = { size: cellWidth, type: WidthType.DXA } as const;
  const emptyCell = () =>
    new TableCell({
      width: widthProps,
      verticalAlign: VerticalAlign.TOP,
      children: [new Paragraph({ children: [textRun('')] })],
    });

  const rows: TableRow[] = [];
  rows.push(
    new TableRow({
      children: [
        new TableCell({
          width: widthProps,
          verticalAlign: VerticalAlign.TOP,
          children: topLeft ? await signatureBlockParagraphs(topLeft, defaults) : [new Paragraph({ children: [textRun('')] })],
        }),
        new TableCell({
          width: widthProps,
          verticalAlign: VerticalAlign.TOP,
          children: topRight ? await signatureBlockParagraphs(topRight, defaults) : [new Paragraph({ children: [textRun('')] })],
        }),
      ],
    })
  );

  for (let i = 0; i < 4; i++) {
    rows.push(new TableRow({ children: [emptyCell(), emptyCell()] }));
  }

  if (bottomCenter) {
    rows.push(
      new TableRow({
        children: [
          new TableCell({
            columnSpan: 2,
            width: { size: cm(14.0), type: WidthType.DXA },
            verticalAlign: VerticalAlign.TOP,
            children: await signatureBlockParagraphs(bottomCenter, defaults),
          }),
        ],
      })
    );
  } else {
    rows.push(new TableRow({ children: [emptyCell(), emptyCell()] }));
  }

  const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  return new Table({
    rows,
    width: { size: cm(14.0), type: WidthType.DXA },
    columnWidths: [cellWidth, cellWidth],
    layout: TableLayoutType.FIXED,
    alignment: AlignmentType.CENTER,
    borders: {
      top: none,
      bottom: none,
      left: none,
      right: none,
      insideHorizontal: none,
      insideVertical: none,
    },
  });
}

async function buildApprovalPage(pageData: AnyRecord, defaults: AnyRecord): Promise<any[]> {
  const out: any[] = [];
  const title = sanitizeInlineText(pageData.judul || 'LEMBAR PENGESAHAN');
  out.push(headingParagraph(title, 1));

  const jenis = sanitizeInlineText(pageData.jenis_laporan || 'LAPORAN PRAKTIK KERJA INDUSTRI');
  out.push(centeredLine(jenis.toUpperCase(), { bold: true }));

  const instansi = sanitizeInlineText(pageData.nama_pt || defaults.nama_instansi);
  if (instansi) out.push(centeredLine(`DI ${instansi.toUpperCase()}`, { bold: true }));

  const tujuan = sanitizeInlineText(pageData.tujuan || '');
  if (tujuan) {
    out.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: pt(6), line: 360, lineRule: LineRuleType.AUTO },
        indent: { left: 0, right: 0, firstLine: 0 },
        keepLines: true,
        children: [textRun(tujuan)],
      })
    );
  }

  const identityLines: [string, any, boolean][] = [
    ['Nama', pageData.nama_penyusun || defaults.nama_lengkap, true],
    ['NIS / NIM', pageData.nis || defaults.nis_nim, false],
    ['Kelas / Program Keahlian', pageData.kelas || defaults.kelas_jurusan, false],
    ['Tahun Pelajaran', pageData.tahun_pelajaran || defaults.tahun_ajaran, false],
  ];
  for (const [label, value, isBold] of identityLines) {
    const text = sanitizeInlineText(value);
    if (!text) continue;
    out.push(centeredLine(`${label}: ${text}`, { bold: isBold && label === 'Nama' }));
  }

  out.push(centeredLine('Tanggal Pengesahan :', { before: 10, after: 28 }));
  out.push(centeredLine(' ', { before: 0, after: 28 }));

  const signersRaw = coerceDictList(pageData.penandatangan);
  const signers = signersRaw.length ? signersRaw : [];
  out.push(await buildSignatureTable(signers, defaults));
  return out;
}

/* ── Kata Pengantar ─────────────────────────────────────────── */

function buildKataPengantar(kp: AnyRecord): any[] {
  const out: any[] = [];
  out.push(headingParagraph(kp.judul || 'KATA PENGANTAR', 1));

  for (const block of paragraphBlocks(kp.kata_pembuka)) {
    out.push(
      new Paragraph({
        alignment: block.length < 85 ? AlignmentType.LEFT : AlignmentType.JUSTIFIED,
        spacing: { before: 0, after: pt(4), line: 360, lineRule: LineRuleType.AUTO },
        indent: { left: 0, right: 0, firstLine: cm(1.27) },
        keepLines: true,
        children: [textRun(block)],
      })
    );
  }

  const ucapan = coerceDictList(kp.ucapan_terima);
  ucapan.forEach((item, idx) => {
    const name = sanitizeInlineText(item.nama);
    const role = sanitizeInlineText(item.jabatan);
    if (!name && !role) return;
    const text = name && role ? `${name}, selaku ${role}.` : name || role;
    out.push(listParagraph(`${idx + 1}.`, '', text, 0));
  });

  for (const block of paragraphBlocks(kp.kata_penutup)) {
    out.push(
      new Paragraph({
        alignment: block.length < 85 ? AlignmentType.LEFT : AlignmentType.JUSTIFIED,
        spacing: { before: pt(4), after: pt(4), line: 360, lineRule: LineRuleType.AUTO },
        indent: { left: 0, right: 0, firstLine: cm(1.27) },
        keepLines: true,
        children: [textRun(block)],
      })
    );
  }

  if (kp.kota_tanggal) {
    const raw = sanitizeInlineText(kp.kota_tanggal);
    const idx = raw.indexOf(',');
    let children: (TextRun | string)[] = [raw];
    if (idx !== -1) {
      const city = raw.slice(0, idx).trim();
      const rest = raw.slice(idx + 1).trim();
      children = [
        new TextRun({ children: [`${city},`, new Tab(), new Tab(), rest], font: FONT, size: BODY_SIZE, color: '000000' }),
      ];
    }
    out.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { before: 0, after: 0, line: 360, lineRule: LineRuleType.AUTO },
        indent: { left: 0, right: 0, firstLine: 0 },
        children: children as any,
      })
    );
  }

  if (kp.nama_penulis) {
    out.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { before: pt(48), after: 0, line: 360, lineRule: LineRuleType.AUTO },
        indent: { left: 0, right: 0, firstLine: 0 },
        children: [textRun(kp.nama_penulis, { bold: true })],
      })
    );
  }

  return out;
}

/* ── Body content ───────────────────────────────────────────── */

async function renderList(lst: AnyRecord, level: number, out: any[]): Promise<void> {
  const mode = String(lst.mode || 'simple').toLowerCase();
  const items = Array.isArray(lst.items) ? lst.items : [];

  for (let index = 0; index < items.length; index++) {
    const item = items[index] || {};
    const style = String(lst.style || '1');
    const label =
      style === 'custom'
        ? sanitizeInlineText(item.label || '')
        : listLabel(style, index + 1);
    const title = mode === 'title' ? sanitizeInlineText(item.judul || '') : '';
    const text = sanitizeInlineText(item.teks || '');

    out.push(listParagraph(label, title, text, level, Boolean(title)));

    const gambarItems = Array.isArray(item.gambar_items) ? item.gambar_items : [];
    for (const image of gambarItems) {
      const maxW = Math.max(TEXT_WIDTH_CM - 2.5 - level * 0.75, 7.0);
      const p = await buildImageParagraph(image.data, maxW, 10);
      if (p) out.push(p);
      const cap = sanitizeInlineText(image.caption || '');
      if (cap) out.push(captionParagraph(cap));
    }

    const anak = Array.isArray(item.anak) ? item.anak : [];
    for (const nested of anak) {
      if (nested && typeof nested === 'object') await renderList(nested, level + 1, out);
    }
  }
}

function buildDataTable(headers: string[], rows: string[][], caption: string): any[] {
  const rowCount = rows.length + (headers.length ? 1 : 0);
  if (rowCount === 0) return [];

  const totalCols = Math.max(headers.length, ...rows.map((r) => r.length), 1);
  const colWidth = TEXT_WIDTH_CM / totalCols;
  const borders = {
    top: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
    bottom: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
    left: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
    right: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
    insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
    insideVertical: { style: BorderStyle.SINGLE, size: 4, color: '000000' },
  };
  const widthProps = { size: cm(colWidth), type: WidthType.DXA } as const;

  const makeCell = (value: string, bold: boolean, align: (typeof AlignmentType)[keyof typeof AlignmentType]) =>
    new TableCell({
      width: widthProps,
      children: [
        new Paragraph({
          alignment: align,
          spacing: { before: 0, after: 0, line: 240, lineRule: LineRuleType.AUTO },
          indent: { left: 0, right: 0, firstLine: 0 },
          keepLines: true,
          children: [textRun(value, { bold })],
        }),
      ],
    });

  const tableRows: TableRow[] = [];
  if (headers.length) {
    tableRows.push(
      new TableRow({
        tableHeader: true,
        children: Array.from({ length: totalCols }, (_, col) =>
          makeCell(headers[col] ?? '', true, AlignmentType.CENTER)
        ),
      })
    );
  }
  for (const row of rows) {
    tableRows.push(
      new TableRow({
        children: Array.from({ length: totalCols }, (_, col) =>
          makeCell(row[col] ?? '', false, AlignmentType.LEFT)
        ),
      })
    );
  }

  const out: any[] = [
    new Table({
      rows: tableRows,
      width: { size: cm(TEXT_WIDTH_CM), type: WidthType.DXA },
      columnWidths: Array.from({ length: totalCols }, () => cm(colWidth)),
      layout: TableLayoutType.FIXED,
      alignment: AlignmentType.CENTER,
      borders,
    }),
  ];
  if (caption.trim()) out.push(captionParagraph(caption));
  return out;
}

async function renderContent(content: AnyRecord, level: number, out: any[]): Promise<void> {
  const type = String(content.type || 'paragraf').toLowerCase();

  if (type === 'paragraf') {
    for (const block of paragraphBlocks(content.teks)) out.push(bodyParagraph(block));
    return;
  }

  if (type === 'heading' || type === 'subheading') {
    const text = sanitizeInlineText(content.teks || content.judul || '');
    if (text) out.push(headingParagraph(text, Math.max(1, Math.min(4, Number(content.level ?? 3) || 3))));
    return;
  }

  if (type === 'gambar') {
    const p = await buildImageParagraph(content.data, 14, 10);
    if (p) out.push(p);
    const cap = sanitizeInlineText(content.caption || '');
    if (cap) out.push(captionParagraph(cap));
    return;
  }

  if (type === 'list') {
    await renderList(content, level, out);
    return;
  }

  if (type === 'tabel') {
    out.push(...buildDataTable(content.headers || [], content.rows || [], content.caption || ''));
  }
}

async function buildBody(isiLaporan: AnyRecord[]): Promise<any[]> {
  const out: any[] = [];
  for (let babIndex = 0; babIndex < isiLaporan.length; babIndex++) {
    if (babIndex > 0) out.push(pageBreakParagraph());
    const bab = isiLaporan[babIndex];
    const [labelBab, judulBab] = splitBabTitle(bab.judul_bab || '', babIndex + 1);
    const babText = `${labelBab}\n${judulBab}`.trim().toUpperCase();
    out.push(headingParagraph(babText, 1));

    const subs = Array.isArray(bab.subs) ? bab.subs : [];
    for (let subIndex = 0; subIndex < subs.length; subIndex++) {
      const sub = subs[subIndex];
      const subheading = sanitizeInlineText(sub.judul_sub || '');
      if (subheading) {
        const subText =
          sub.label_sub !== undefined
            ? subheading
            : ensureAlphaPrefix(subheading, subIndex + 1);
        out.push(headingParagraph(subText, 2));
      }
      for (const content of sub.contents || []) {
        await renderContent(content, 0, out);
      }
    }
  }
  return out;
}

function buildReferences(rujukan: AnyRecord[]): any[] {
  if (!rujukan.length) return [];
  const out: any[] = [pageBreakParagraph(), headingParagraph('DAFTAR PUSTAKA', 1)];
  for (const item of rujukan) {
    const text = sanitizeInlineText(item.teks || '');
    if (!text) continue;
    for (const block of paragraphBlocks(text)) out.push(referenceParagraph(block));
  }
  return out;
}

async function buildLampiran(lampiran: AnyRecord[]): Promise<any[]> {
  if (!lampiran.length) return [];
  const out: any[] = [pageBreakParagraph(), headingParagraph('LAMPIRAN', 1)];
  for (const item of lampiran) {
    if (item.judul) out.push(headingParagraph(item.judul, 2));
    for (const block of paragraphBlocks(item.teks)) out.push(bodyParagraph(block));
    if (item.data) {
      const p = await buildImageParagraph(item.data, TEXT_WIDTH_CM - 1.0, 12);
      if (p) out.push(p);
    }
  }
  return out;
}

/* ── Sections & document ────────────────────────────────────── */

function pageProperties(numberFormat?: string, start?: number) {
  const page: AnyRecord = {
    size: { width: cm(21), height: cm(29.7) },
    margin: {
      top: cm(MARGIN_TOP_CM),
      bottom: cm(MARGIN_BOTTOM_CM),
      left: cm(MARGIN_LEFT_CM),
      right: cm(MARGIN_RIGHT_CM),
      header: cm(1.5),
      footer: cm(1.5),
      gutter: 0,
    },
  };
  if (numberFormat) {
    page.pageNumbers = { start: start ?? 1, formatType: numberFormat };
  }
  return page;
}

function pageFooter(): Footer {
  return new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { before: 0, after: 0, line: 240, lineRule: LineRuleType.AUTO },
        children: [
          new TextRun({
            children: [PageNumber.CURRENT],
            font: FONT,
            size: BODY_SIZE,
            color: '000000',
          }),
        ],
      }),
    ],
  });
}

function emptyFooter(): Footer {
  return new Footer({
    children: [new Paragraph({ children: [textRun('')] })],
  });
}

async function buildCover(data: AnyRecord): Promise<any[]> {
  const out: any[] = [];
  const titles: [string, boolean, number, number][] = [
    ['LAPORAN', true, 40, 8],
    ['PRAKTIK KERJA INDUSTRI (PRAKERIN)', true, 36, 8],
    [`DI ${String(data.nama_instansi || '').toUpperCase()}`, true, 36, 26],
  ];
  for (const [text, bold, size, after] of titles) {
    out.push(centeredLine(text, { bold, size, before: 0, after, line: 360 }));
  }

  const coverImageSource =
    sanitizeInlineText(data.cover_image_path) || data.cover_image_base64 || null;
  const coverImg = await prepareImage(coverImageSource);
  if (coverImg) {
    out.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: pt(12), after: pt(24), line: 240, lineRule: LineRuleType.AUTO },
        indent: { left: 0, right: 0, firstLine: 0 },
        children: [imageRun(coverImg, 7.5, 7.5)],
      })
    );
  }

  const identity: [string, boolean, number, number][] = [
    ['Disusun Oleh', false, 28, 4],
    [data.nama_lengkap || '', true, 30, 4],
    [data.nis_nim || '', false, 26, 4],
    [data.kelas_jurusan || '', false, 26, 18],
    [data.nama_sekolah || '', true, 30, 4],
    [`TAHUN PELAJARAN ${data.tahun_ajaran || ''}`, false, 28, 0],
  ];
  for (const [rawText, bold, size, after] of identity) {
    const text = sanitizeInlineText(rawText);
    if (!text) continue;
    out.push(centeredLine(text, { bold, size, before: 0, after, line: 360 }));
  }
  return out;
}

export async function generateLaporanPkl(dataInput: AnyRecord): Promise<Buffer> {
  const data = normalizeData(dataInput);

  const validFields = ['nama_lengkap', 'nama_instansi'] as const;
  for (const field of validFields) {
    if (!sanitizeInlineText(data[field])) {
      throw new Error(`Field '${field}' wajib diisi`);
    }
  }

  const hasCover = Boolean(data.buat_cover);
  const hasPreliminary = Boolean(
    (data.pengesahan && data.pengesahan.length) ||
      data.kata_pengantar?.judul ||
      data.buat_daftar_isi
  );
  const hasMain = Boolean(
    (data.isi_laporan && data.isi_laporan.length) ||
      (data.rujukan && data.rujukan.length) ||
      (data.lampiran && data.lampiran.length)
  );

  const sections: AnyRecord[] = [];

  if (hasCover) {
    sections.push({
      properties: { page: pageProperties() },
      footers: { default: emptyFooter() },
      children: await buildCover(data),
    });
  }

  if (hasPreliminary) {
    const preliminaryChildren: any[] = [];
    let chunksBuilt = 0;

    for (const approval of data.pengesahan || []) {
      if (chunksBuilt) preliminaryChildren.push(pageBreakParagraph());
      preliminaryChildren.push(...(await buildApprovalPage(approval, data)));
      chunksBuilt++;
    }

    if (data.kata_pengantar?.judul) {
      if (chunksBuilt) preliminaryChildren.push(pageBreakParagraph());
      preliminaryChildren.push(...buildKataPengantar(data.kata_pengantar));
      chunksBuilt++;
    }

    if (data.buat_daftar_isi) {
      if (chunksBuilt) preliminaryChildren.push(pageBreakParagraph());
      preliminaryChildren.push(centeredLine('DAFTAR ISI', { bold: true, size: HEADING_SIZE, after: 24 }));
      preliminaryChildren.push(
        new TableOfContents("Daftar Isi", {
          hyperlink: true,
          headingStyleRange: '1-3',
          hideTabAndPageNumbersInWebView: true,
          useAppliedParagraphOutlineLevel: true,
          beginDirty: true,
        })
      );
      chunksBuilt++;
    }

    sections.push({
      properties: {
        type: SectionType.NEXT_PAGE,
        page: pageProperties(NumberFormat.LOWER_ROMAN, 1),
      },
      footers: { default: pageFooter() },
      children: preliminaryChildren,
    });
  }

  if (hasMain) {
    const mainChildren: any[] = [];
    mainChildren.push(...(await buildBody(data.isi_laporan || [])));
    mainChildren.push(...buildReferences(data.rujukan || []));
    mainChildren.push(...(await buildLampiran(data.lampiran || [])));

    sections.push({
      properties: {
        type: SectionType.NEXT_PAGE,
        page: pageProperties(NumberFormat.DECIMAL, 1),
      },
      footers: { default: pageFooter() },
      children: mainChildren,
    });
  }

  if (!sections.length) {
    sections.push({
      properties: { page: pageProperties() },
      children: [new Paragraph({ children: [textRun('Laporan PKL')] })],
    });
  }

  const doc = new Document({
    creator: 'Tiyoy Creative',
    title: 'Laporan PKL',
    description: 'Sistem Laporan PKL Otomatis',
    pageNumbers: estimatePageNumbers,
    features: { updateFields: true },
    styles: {
      default: {
        document: {
          run: { font: FONT, size: BODY_SIZE, color: '000000' },
          paragraph: {
            spacing: { before: 0, after: 0, line: 360, lineRule: LineRuleType.AUTO },
          },
        },
      },
    },
    sections,
  });

  return Packer.toBuffer(doc);
}
