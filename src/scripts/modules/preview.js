/* ============================================================
   modules/preview.js — Live Preview Dokumen
   Menampilkan pratinjau halaman laporan secara langsung pada
   step Pengesahan (2) sampai Rujukan (5).
   ============================================================ */

'use strict';

import { currentStep } from './wizard.js';
import { getUcapanRoles, joinUcapanRoles } from './kata-pengantar.js';

const STEP_NAMES = {
    2: 'Pengesahan',
    3: 'Kata Pengantar',
    4: 'Isi Laporan',
    5: 'Pustaka',
    6: 'Opsi & Generate',
};

let _timer = null;
let _initialized = false;
const _fileUrls = new WeakMap();

/* ── Helpers ────────────────────────────────────────────────── */

function esc(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getText(id) {
    return document.getElementById(id)?.value?.trim() ?? '';
}

function val(selector, root = document) {
    return root.querySelector(selector)?.value?.trim() ?? '';
}

function _toRoman(n) {
    const map = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
        [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
    let result = '';
    let current = Math.max(1, Number(n) || 1);
    for (const [value, symbol] of map) {
        while (current >= value) { result += symbol; current -= value; }
    }
    return result;
}

function labelFor(style, n) {
    switch (style) {
        case '1': return `${n}.`;
        case 'a': return `${String.fromCharCode(96 + n)}.`;
        case 'A': return `${String.fromCharCode(64 + n)}.`;
        case 'i': return `${_toRoman(n).toLowerCase()}.`;
        case 'I': return `${_toRoman(n)}.`;
        case 'bullet': return '•';
        case 'none': return '';
        default: return `${n}.`;
    }
}

function renderParagraphs(text, extraClass = '') {
    const blocks = String(text || '')
        .replace(/\r\n?/g, '\n')
        .split(/\n{2,}/)
        .map((block) => block.replace(/\s*\n\s*/g, ' ').trim())
        .filter(Boolean);
    if (!blocks.length) return '';
    return blocks
        .map((block) => `<p class="pv-para ${extraClass}">${esc(block)}</p>`)
        .join('');
}

function wrapPage(inner, label, pageNumber = '') {
    const footer = [label, pageNumber].filter(Boolean).join(' · ');
    return `<article class="preview-page" data-preview-page="${esc(label)}">${inner}` +
        `<div class="pv-page-footer">${esc(footer)}</div></article>`;
}

function emptyState(message) {
    return `<p class="pv-empty">${esc(message)}</p>`;
}

function filePreviewUrl(input) {
    const file = input?.files?.[0];
    if (!file) return null;
    if (!_fileUrls.has(file)) _fileUrls.set(file, URL.createObjectURL(file));
    return _fileUrls.get(file);
}

/* ── Step 2: Lembar Pengesahan ──────────────────────────────── */

function signerBlockHtml(signer, center = false) {
    const role = signer.jabatan || 'Pihak Terkait';
    let lines = [role];
    if (role.toLowerCase() === 'kepala sekolah') {
        lines = ['Mengetahui,', `Kepala ${getText('namaSekolah') || 'Sekolah'}`];
    }
    const imageHtml = signer.imageUrl
        ? `<img class="pv-sign-img" src="${esc(signer.imageUrl)}" alt="Tanda tangan">`
        : '<div class="pv-sign-space" aria-hidden="true"></div>';

    return `
        <div class="pv-sign-block${center ? ' pv-sign-block--center' : ''}">
            ${lines.map((line) => `<p class="pv-sign-role">${esc(line)}</p>`).join('')}
            ${imageHtml}
            <p class="pv-sign-name">${esc(signer.nama || '_______________')}</p>
        </div>`;
}

function renderPengesahanPages() {
    const items = [...document.querySelectorAll('.pengesahan-item')];
    if (!items.length) {
        return [wrapPage(emptyState('Belum ada halaman pengesahan.'), 'Pengesahan')];
    }

    return items.map((item, idx) => {
        const root = item.querySelector('.pengesahan-container') || item;

        const judul = val('.input-judul', root) || 'LEMBAR PENGESAHAN';
        const instansi = val('.input-pt', root) || getText('namaInstansi');
        const jenis = 'LAPORAN PRAKERIN';
        const tujuan = val('.input-tujuan', root);
        const nama = val('.input-nama', root) || getText('namaLengkap');
        const nis = val('.input-nis', root) || getText('nisNim');
        const kelas = val('.input-kelas', root) || getText('kelasJurusan');
        const tahun = val('.input-tahun', root);
        const tanggal = val('.input-tanggal', root);

        const identityLines = [
            ['Nama', nama],
            ['NIS / NIM', nis],
            ['Kelas / Program Keahlian', kelas],
            ['Tahun Pelajaran', tahun],
        ].filter(([, value]) => value);

        const ttds = [...root.querySelectorAll('.ttd-item')].map((ttd) => {
            const select = ttd.querySelector('.input-jabatan-select');
            let jabatan = select?.value ?? '';
            if (jabatan === 'custom') jabatan = val('.input-jabatan-ttd', ttd);
            const fileInput = ttd.querySelector('.input-file-ttd');
            return {
                nama: val('.input-nama-ttd', ttd),
                jabatan,
                imageUrl: filePreviewUrl(fileInput),
            };
        });

        const signersHtml = ttds.length
            ? `<div class="pv-sign-grid">
                    ${signerBlockHtml(ttds[0])}
                    ${ttds[1] ? signerBlockHtml(ttds[1]) : '<div></div>'}
                    ${ttds[2] ? signerBlockHtml(ttds[2], true) : ''}
               </div>`
            : emptyState('Belum ada penandatangan. Klik "Tambah Penandatangan" untuk menambahkan.');

        const html = `
            <h3 class="pv-title">${esc(judul)}</h3>
            <p class="pv-center"><strong>${esc(jenis)}</strong></p>
            ${instansi ? `<p class="pv-center"><strong>DI ${esc(instansi.toUpperCase())}</strong></p>` : ''}
            ${tujuan ? `<p class="pv-center">${esc(tujuan)}</p>` : ''}
            <div class="pv-identity">
                ${identityLines.map(([label, value]) =>
                    `<p class="pv-center ${label === 'Nama' ? 'pv-strong' : ''}">${esc(label)}: ${esc(value)}</p>`
                ).join('')}
            </div>
            <p class="pv-center" style="margin-top:10px;">Tanggal Pengesahan : ${esc(tanggal)}</p>
            <div style="height:14px;"></div>
            ${signersHtml}
        `;
        return wrapPage(html, `Pengesahan ${idx + 1}`, _toRoman(idx + 1).toLowerCase());
    });
}

/* ── Step 3: Kata Pengantar ─────────────────────────────────── */

function renderKataPengantarPage() {
    const judul = getText('kpJudul') || 'KATA PENGANTAR';
    const pembuka = [...document.querySelectorAll('#containerKataPembuka .input-paragraf-pembuka')]
        .map((el) => el.value.trim())
        .filter(Boolean);
    const penutup = [...document.querySelectorAll('#containerKataPenutup .input-paragraf-penutup')]
        .map((el) => el.value.trim())
        .filter(Boolean);
    const ucapan = [...document.querySelectorAll('#containerUcapanTerimaKasih .ucapan-item')]
        .map((item) => ({
            nama: val('.input-ucapan-nama', item),
            jabatan: joinUcapanRoles(getUcapanRoles(item)),
        }))
        .filter((u) => u.nama || u.jabatan);
    const kotaTanggal = getText('kpKotaTanggal');
    const penulis = getText('kpNamaPenulis');

    const parts = [];
    parts.push(`<h3 class="pv-title">${esc(judul)}</h3>`);

    pembuka.forEach((text) => parts.push(renderParagraphs(text)));
    ucapan.forEach((u, idx) => {
        const text = u.nama && u.jabatan
            ? `${u.nama}, selaku ${u.jabatan}.`
            : (u.nama || u.jabatan);
        parts.push(`<div class="pv-list-item"><span class="pv-list-label">${idx + 1}.</span><div class="pv-list-body">${esc(text)}</div></div>`);
    });
    penutup.forEach((text) => parts.push(renderParagraphs(text)));

    if (kotaTanggal) parts.push(`<p class="pv-right" style="margin-top:14px;">${esc(kotaTanggal)}</p>`);
    if (penulis) parts.push(`<p class="pv-right pv-strong" style="margin-top:22px;">${esc(penulis)}</p>`);

    const hasContent = pembuka.length || penutup.length || ucapan.length || kotaTanggal || penulis;
    if (!hasContent) parts.push(emptyState('Kata pengantar masih kosong. Isi paragraf untuk melihat pratinjau.'));

    const approvalCount = document.querySelectorAll('.pengesahan-item').length;
    return wrapPage(parts.join(''), 'Kata Pengantar', _toRoman(approvalCount + 1).toLowerCase());
}

/* ── Step 4: Isi Laporan ────────────────────────────────────── */

function figureHtml(gambarEl) {
    const previewImg = gambarEl.querySelector('.preview-gambar img');
    const fileInput = gambarEl.querySelector('.input-gambar');
    const src = previewImg?.src || filePreviewUrl(fileInput);
    const caption = val('.input-caption', gambarEl);

    if (!src) {
        return `<div class="pv-figure pv-empty" style="padding:12px 0;">Gambar belum dipilih</div>`;
    }
    return `
        <figure class="pv-figure">
            <img src="${esc(src)}" alt="${esc(caption || 'Gambar')}">
            ${caption ? `<figcaption class="pv-caption">${esc(caption)}</figcaption>` : ''}
        </figure>`;
}

function renderListHtml(wrapper, depth = 0) {
    const style = wrapper.querySelector(':scope > .list-header > .list-style')?.value ?? '1';
    const mode = wrapper.querySelector(':scope > .list-header > .list-mode')?.value ?? 'simple';
    const listContainer = wrapper.querySelector(':scope > .list-items-container');
    if (!listContainer) return '';

    const items = [...listContainer.querySelectorAll(':scope > .list-item')];
    if (!items.length) return '';

    const itemsHtml = items.map((item, idx) => {
        let label;
        if (style === 'custom') {
            label = val(':scope > .list-custom-label', item);
        } else {
            const labelEl = item.querySelector(':scope > .list-item-label');
            const visible = labelEl && labelEl.style.display !== 'none';
            label = visible ? labelEl.textContent.trim() : labelFor(style, idx + 1);
        }

        const title = mode === 'title' ? val('.input-judul-item', item) : '';
        const text = val('.input-teks-item', item);

        const bodyParts = [];
        if (title) bodyParts.push(`<span class="pv-list-title">${esc(title)}</span>`);
        if (text) bodyParts.push(`<span class="pv-list-desc">${title ? ' ' : ''}${esc(text)}</span>`);

        const images = [...item.querySelectorAll(':scope > .flex-grow-1 > .item-extra-container > .gambar-item')];
        images.forEach((gambar) => bodyParts.push(figureHtml(gambar)));

        const nestedWrappers = [...item.querySelectorAll(':scope > .flex-grow-1 > .nested-list-container > [data-list-wrapper]')];
        nestedWrappers.forEach((nested) => bodyParts.push(renderListHtml(nested, depth + 1)));

        if (!bodyParts.length) bodyParts.push('<span class="pv-muted">—</span>');

        return `
            <div class="pv-list-item">
                <span class="pv-list-label">${esc(label)}</span>
                <div class="pv-list-body">${bodyParts.join('')}</div>
            </div>`;
    }).join('');

    return `<div class="pv-list${depth > 0 ? ' pv-nested' : ''}">${itemsHtml}</div>`;
}

function renderContentHtml(container) {
    const parts = [];
    for (const child of container.children) {
        if (child.matches('[data-list-wrapper]')) {
            parts.push(renderListHtml(child));
            continue;
        }
        if (child.classList.contains('gambar-item')) {
            parts.push(figureHtml(child));
            continue;
        }
        const textarea = child.querySelector('textarea');
        if (textarea) parts.push(renderParagraphs(textarea.value));
    }
    return parts.join('');
}

function renderIsiPages() {
    const babs = [...document.querySelectorAll('#containerIsi > .isi-bab')];
    if (!babs.length) {
        return [wrapPage(emptyState('Belum ada isi laporan. Klik "Tambah BAB" untuk mulai menyusun.'), 'Isi Laporan')];
    }

    return babs.map((bab, babIdx) => {
        const labelBab = bab.querySelector('.bab-label')?.textContent?.trim() || `BAB ${babIdx + 1}`;
        const judulBab = bab.querySelector(':scope > input[type="text"]')?.value?.trim() || '';

        const parts = [];
        parts.push(`<h3 class="pv-title">${esc(labelBab)}${judulBab ? `<br>${esc(judulBab.toUpperCase())}` : ''}</h3>`);

        const subs = [...bab.querySelectorAll(':scope > .sub-container > .isi-sub')];
        subs.forEach((sub, subIdx) => {
            const styleSub = sub.querySelector('.sub-style')?.value ?? 'A';
            const labelInput = sub.querySelector('.sub-label-input');
            const labelSub = labelInput
                ? labelInput.value.trim()
                : labelFor(styleSub, subIdx + 1);
            const judulSub = val('input[type="text"]:not(.sub-label-input)', sub);

            if (labelSub || judulSub) {
                parts.push(`<p class="pv-subheading">${esc([labelSub, judulSub].filter(Boolean).join(' '))}</p>`);
            }

            const contentContainer = sub.querySelector(':scope > .content-container');
            if (contentContainer) parts.push(renderContentHtml(contentContainer));
        });

        if (parts.length === 1) parts.push(emptyState('Bab ini belum memiliki sub bab.'));

        return wrapPage(parts.join(''), `BAB ${babIdx + 1}`, String(babIdx + 1));
    });
}

/* ── Step 5: Daftar Pustaka ─────────────────────────────────── */

function renderRujukanPage() {
    const refs = [...document.querySelectorAll('.rujukan-item .input-rujukan')]
        .map((el) => el.value.trim())
        .filter(Boolean);

    const parts = ['<h3 class="pv-title">DAFTAR PUSTAKA</h3>'];
    if (!refs.length) {
        parts.push(emptyState('Belum ada pustaka. Klik "Tambah Pustaka" untuk menambahkan.'));
    } else {
        refs.forEach((text) => {
            parts.push(renderParagraphs(text, 'pv-ref'));
        });
    }
    const babCount = document.querySelectorAll('#containerIsi > .isi-bab').length;
    return wrapPage(parts.join(''), 'Daftar Pustaka', String(babCount + 1));
}

/* ── Step 6: Cover & Daftar Isi ─────────────────────────────── */

function renderCoverPage() {
    const nama = getText('namaLengkap');
    const instansi = getText('namaInstansi');
    const nis = getText('nisNim');
    const kelas = getText('kelasJurusan');
    const sekolah = getText('namaSekolah');
    const year = new Date().getFullYear();
    const tahun = getText('tahunAjaran') || `${year}/${year + 1}`;

    const coverImg = document.getElementById('coverPreviewImg');
    const src = coverImg?.getAttribute('src')?.trim() || '';
    const logoHtml = src
        ? `<div class="pv-cover-logo"><img src="${esc(src)}" alt="Logo sampul"></div>`
        : '<div class="pv-cover-logo pv-cover-logo--empty">Logo / gambar sampul belum dipilih</div>';

    const identity = [
        ['Disusun Oleh', false],
        [nama, true],
        [nis, false],
        [kelas, false],
        [sekolah, true],
        [`TAHUN PELAJARAN ${tahun}`, false],
    ].filter(([text]) => text);

    const html = `
        <div class="pv-cover">
            <p class="pv-cover-title pv-cover-title--xl">LAPORAN</p>
            <p class="pv-cover-title">PRAKTIK KERJA INDUSTRI (PRAKERIN)</p>
            ${instansi ? `<p class="pv-cover-title">DI ${esc(instansi.toUpperCase())}</p>` : ''}
            ${logoHtml}
            <div class="pv-cover-identity">
                ${identity.map(([text, bold]) =>
                    `<p class="pv-cover-line${bold ? ' pv-strong' : ''}">${esc(text.toUpperCase())}</p>`
                ).join('')}
            </div>
        </div>`;
    return wrapPage(html, 'Cover');
}

function collectTocEntries() {
    const entries = [];
    let prelimPage = 1;
    const roman = (n) => _toRoman(n).toLowerCase();

    const approvals = [...document.querySelectorAll('.pengesahan-item')];
    approvals.forEach((item) => {
        const root = item.querySelector('.pengesahan-container') || item;
        entries.push({
            level: 1,
            text: val('.input-judul', root) || 'LEMBAR PENGESAHAN',
            page: roman(prelimPage),
        });
        prelimPage++;
    });

    entries.push({
        level: 1,
        text: getText('kpJudul') || 'KATA PENGANTAR',
        page: roman(prelimPage),
    });

    let bodyPage = 1;
    const babs = [...document.querySelectorAll('#containerIsi > .isi-bab')];
    babs.forEach((bab, babIdx) => {
        if (babIdx > 0) bodyPage++;
        const labelBab = bab.querySelector('.bab-label')?.textContent?.trim() || `BAB ${babIdx + 1}`;
        const judulBab = bab.querySelector(':scope > input[type="text"]')?.value?.trim() || '';
        entries.push({
            level: 1,
            text: `${labelBab}${judulBab ? ` ${judulBab}` : ''}`.toUpperCase(),
            page: String(bodyPage),
        });

        const subs = [...bab.querySelectorAll(':scope > .sub-container > .isi-sub')];
        subs.forEach((sub, subIdx) => {
            const styleSub = sub.querySelector('.sub-style')?.value ?? 'A';
            const labelInput = sub.querySelector('.sub-label-input');
            const labelSub = labelInput ? labelInput.value.trim() : labelFor(styleSub, subIdx + 1);
            const judulSub = val('input[type="text"]:not(.sub-label-input)', sub);
            const text = [labelSub, judulSub].filter(Boolean).join(' ').trim();
            if (text) entries.push({ level: 2, text, page: String(bodyPage) });
        });
    });

    const refs = [...document.querySelectorAll('.rujukan-item .input-rujukan')]
        .map((el) => el.value.trim())
        .filter(Boolean);
    if (refs.length) {
        bodyPage++;
        entries.push({ level: 1, text: 'DAFTAR PUSTAKA', page: String(bodyPage) });
    }

    return entries;
}

function renderDaftarIsiPage() {
    const entries = collectTocEntries();
    const parts = ['<h3 class="pv-title">DAFTAR ISI</h3>'];
    if (!entries.length) {
        parts.push(emptyState('Belum ada bagian untuk ditampilkan di daftar isi.'));
    } else {
        entries.forEach((entry) => {
            parts.push(`
                <div class="pv-toc-row${entry.level > 1 ? ' pv-toc-row--sub' : ''}">
                    <span class="pv-toc-text">${esc(entry.text)}</span>
                    <span class="pv-toc-dots" aria-hidden="true"></span>
                    <span class="pv-toc-page">${esc(entry.page)}</span>
                </div>`);
        });
    }
    return wrapPage(parts.join(''), 'Daftar Isi', _toRoman(document.querySelectorAll('.pengesahan-item').length + 2).toLowerCase());
}

/* ── Public API ─────────────────────────────────────────────── */

export function refreshPreview() {
    const column = document.getElementById('previewColumn');
    const panel = document.getElementById('previewPanel');
    if (!column || !panel) return;

    const step = Number(currentStep);
    const show = step >= 2 && step <= 6;
    column.classList.toggle('d-none', !show);
    panel.hidden = !show;
    if (!show) return;

    const stepNameEl = document.getElementById('previewStepName');
    if (stepNameEl) stepNameEl.textContent = STEP_NAMES[step] || '';

    const pages = [];
    if (step === 6) {
        if (document.getElementById('switchCover')?.checked) {
            pages.push(renderCoverPage());
        }
        pages.push(...renderPengesahanPages());
        pages.push(renderKataPengantarPage());
        if (document.getElementById('switchDaftarIsi')?.checked) {
            pages.push(renderDaftarIsiPage());
        }
        pages.push(...renderIsiPages());
        pages.push(renderRujukanPage());
    } else {
        if (step >= 2) pages.push(...renderPengesahanPages());
        if (step >= 3) pages.push(renderKataPengantarPage());
        if (step >= 4) pages.push(...renderIsiPages());
        if (step >= 5) pages.push(renderRujukanPage());
    }

    const pagesEl = document.getElementById('previewPages');
    if (pagesEl) pagesEl.innerHTML = pages.join('');

    const countEl = document.getElementById('previewPageCount');
    if (countEl) countEl.textContent = `${pages.length} halaman`;
}

export function initPreview() {
    if (_initialized) return;
    _initialized = true;

    const schedule = (delay = 160) => {
        clearTimeout(_timer);
        _timer = setTimeout(refreshPreview, delay);
    };

    document.addEventListener('input', (e) => {
        if (e.target.closest?.('#previewColumn')) return;
        schedule(160);
    });

    document.addEventListener('change', (e) => {
        if (e.target.closest?.('#previewColumn')) return;
        schedule(160);
    });

    document.addEventListener('click', (e) => {
        const btn = e.target.closest?.('button');
        if (!btn || btn.closest('#previewColumn')) return;
        const onclick = btn.getAttribute('onclick') || '';
        const isRemove = /hapus/i.test(onclick) || /hapus/i.test(btn.innerText || '');
        schedule(isRemove ? 360 : 80);
    });

    const wrapIds = [
        'containerlembarpengesahan',
        'containerKataPembuka',
        'containerUcapanTerimaKasih',
        'containerKataPenutup',
        'containerIsi',
        'containerRujukan',
    ];
    const observer = new MutationObserver(() => schedule(100));
    wrapIds.forEach((id) => {
        const el = document.getElementById(id);
        if (el) observer.observe(el, { childList: true, subtree: true, characterData: true });
    });

    const coverPreview = document.getElementById('coverImagePreview');
    if (coverPreview) {
        const coverObserver = new MutationObserver(() => schedule(120));
        coverObserver.observe(coverPreview, {
            attributes: true,
            attributeFilter: ['src', 'style'],
            childList: true,
            subtree: true,
        });
    }
}
