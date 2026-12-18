import type { APIRoute } from 'astro';
import { generateLaporanPkl } from '../lib/doc-generator';

const ALLOWED_IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp'];

function jsonError(message: string, status: number) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function sanitizeFilename(name: string) {
  return String(name || 'Siswa')
    .trim()
    .replace(/[^\w\s.-]/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 40) || 'Siswa';
}

export const POST: APIRoute = async ({ request }) => {
  try {
    const contentType = request.headers.get('content-type') || '';
    let data: Record<string, any> | null = null;

    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData();
      const rawData = form.get('data');
      if (!rawData || typeof rawData !== 'string') {
        return jsonError("Field 'data' tidak ditemukan di form", 400);
      }
      try {
        data = JSON.parse(rawData);
      } catch (err: any) {
        return jsonError(`JSON tidak valid: ${err?.message || err}`, 400);
      }

      const coverFile = form.get('cover_image');
      if (coverFile && typeof coverFile === 'object' && 'arrayBuffer' in coverFile) {
        const file = coverFile as File;
        const ext = (file.name || '').split('.').pop()?.toLowerCase() || '';
        if (file.size > 0 && ALLOWED_IMAGE_EXTENSIONS.includes(ext)) {
          const buffer = Buffer.from(await file.arrayBuffer());
          const mime =
            ext === 'jpg' || ext === 'jpeg'
              ? 'image/jpeg'
              : ext === 'svg'
                ? 'image/svg+xml'
                : `image/${ext}`;
          data!.cover_image_base64 = `data:${mime};base64,${buffer.toString('base64')}`;
        }
      }
    } else {
      try {
        data = await request.json();
      } catch {
        data = null;
      }
      if (!data || typeof data !== 'object') {
        return jsonError('Body JSON tidak valid atau kosong', 400);
      }
    }

    for (const field of ['nama_lengkap', 'nama_instansi']) {
      const value = data?.[field];
      if (!(typeof value === 'string' && value.trim())) {
        return jsonError(`Field '${field}' wajib diisi`, 400);
      }
    }

    const docBuffer = await generateLaporanPkl(data!);
    const safeName = sanitizeFilename(data!.nama_lengkap);
    const filename = `Laporan_PKL_${safeName}.docx`;

    return new Response(new Uint8Array(docBuffer), {
      status: 200,
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        'Content-Length': String(docBuffer.length),
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: any) {
    console.error('[generate] Error:', err);
    const message = err?.message || 'Terjadi kesalahan saat generate laporan';
    const status = message.includes('wajib diisi') ? 400 : 500;
    return jsonError(
      status === 400 ? message : `Terjadi kesalahan: ${message}`,
      status
    );
  }
};
