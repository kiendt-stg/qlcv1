const SCANSIGN_FORM_IMPORT_URL = 'http://localhost:47890/api/form-import';
const SCANSIGN_DEFAULT_PRESET = 'color-ink-bw-doc';

function escapeHtmlTitle(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildScanSignFileName(): string {
  return `HopDong_${Date.now()}.pdf`;
}

/**
 * Renders a .docx Blob into a standalone, print-ready A4 HTML document
 * preserving Word layout, tables, fonts, headers/footers, and base64 images.
 */
export async function convertDocxBlobToContractHtml(
  docxBlob: Blob,
  docTitle = 'HopDong'
): Promise<string> {
  const buffer = await docxBlob.arrayBuffer();
  const { renderAsync } = await import('docx-preview');

  const bodyHost = document.createElement('div');
  const styleHost = document.createElement('div');

  await renderAsync(buffer, bodyHost, styleHost, {
    inWrapper: true,
    ignoreWidth: false,
    ignoreHeight: false,
    breakPages: true,
    experimental: true,
    useBase64URL: true,
    renderHeaders: true,
    renderFooters: true,
    ignoreLastRenderedPageBreak: false,
  });

  const stylesHtml = styleHost.innerHTML || '';
  const bodyHtml = bodyHost.innerHTML || '';

  return [
    '<!DOCTYPE html>',
    '<html lang="vi">',
    '<head>',
    '  <meta charset="utf-8" />',
    `  <title>${escapeHtmlTitle(docTitle)}</title>`,
    '  <style>',
    '    @page { size: A4; margin: 0; }',
    '    html, body { margin: 0; padding: 0; background: #ffffff; color: #000000; font-family: "Times New Roman", Times, serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }',
    '    .docx-wrapper { background: #ffffff !important; padding: 0 !important; margin: 0 !important; display: block !important; }',
    '    section.docx { margin: 0 auto !important; box-shadow: none !important; border: none !important; background: #ffffff !important; page-break-after: always; break-after: page; }',
    '    section.docx:last-child { page-break-after: auto; break-after: auto; }',
    '  </style>',
    stylesHtml,
    '</head>',
    '<body>',
    bodyHtml,
    '</body>',
    '</html>',
  ].join('\n');
}

export interface SendToScanSignResult {
  ok: boolean;
  fileName: string;
  message: string;
}

function submitHiddenFormToScanSign(fields: Record<string, string>): void {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = SCANSIGN_FORM_IMPORT_URL;
  form.target = '_blank';
  form.acceptCharset = 'UTF-8';
  form.style.display = 'none';

  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }

  document.body.appendChild(form);
  try {
    form.submit();
  } finally {
    form.remove();
  }
}

/**
 * Submits a contract HTML payload to the local ScanSign PDF Studio app
 * via a hidden POST form targeting _blank (avoids HTTPS iframe Mixed Content fetch blocks).
 */
export function sendContractHtmlToScanSign(params: {
  html: string;
  fileName?: string;
  autoPreset?: string;
}): SendToScanSignResult {
  const fileName = params.fileName?.trim() || buildScanSignFileName();
  try {
    submitHiddenFormToScanSign({
      fileName,
      type: 'html',
      html: params.html,
      autoPreset: params.autoPreset || SCANSIGN_DEFAULT_PRESET,
    });
    return {
      ok: true,
      fileName,
      message: `Đã gửi "${fileName}" sang ScanSign PDF Studio ở tab mới. Nếu tab không mở được, hãy chạy app ScanSign PDF Studio (start-app.bat).`,
    };
  } catch {
    return {
      ok: false,
      fileName,
      message:
        'Không thể mở ScanSign PDF Studio. Vui lòng chạy app ScanSign PDF Studio (start-app.bat) và cho phép mở tab mới trên trình duyệt.',
    };
  }
}

export async function sendDocxBlobToScanSign(params: {
  blob: Blob;
  sourceFileName?: string;
  autoPreset?: string;
}): Promise<SendToScanSignResult> {
  const fileName = buildScanSignFileName();
  const docTitle =
    String(params.sourceFileName || '')
      .replace(/\.(docx?|pdf)$/i, '')
      .trim() || fileName.replace(/\.pdf$/i, '');
  const html = await convertDocxBlobToContractHtml(params.blob, docTitle);
  return sendContractHtmlToScanSign({
    html,
    fileName,
    autoPreset: params.autoPreset,
  });
}
