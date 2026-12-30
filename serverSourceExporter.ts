import fs from "fs";
import path from "path";
import PizZip from "pizzip";

const ALLOWED_ROOT_FILES = [
  "package.json",
  "tsconfig.json",
  "vite.config.ts",
  "index.html",
  "capacitor.config.json",
  ".env.example",
  ".gitignore",
  "README.md",
  "metadata.json",
  "server.ts",
  "serverTelegramFeatures.ts",
  "serverTelegramProjectQa.ts",
  "serverSourceExporter.ts",
  "favicon.ico",
];

const ALLOWED_ROOT_DIRS = ["src", "public"];

const TEXT_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".json",
  ".css",
  ".scss",
  ".html",
  ".md",
  ".txt",
  ".svg",
  ".xml",
  ".yml",
  ".yaml",
  ".example",
  ".gitignore",
]);

const EXCLUDED_BASENAMES = new Set([
  ".env",
  ".env.local",
  ".env.production",
  ".env.development",
  "firebase-applet-config.json",
  "bun.lock",
  "package-lock.json",
]);

const EXCLUDED_DIRS = new Set([
  "node_modules",
  "dist",
  "dev-dist",
  ".git",
  ".aistudio",
  "aistudio",
  ".cache",
  "tmp",
]);

const CLEAN_FIREBASE_APPLET_CONFIG = JSON.stringify(
  {
    projectId: "your-firebase-project-id",
    appId: "1:000000000000:web:0000000000000000000000",
    apiKey: "YOUR_FIREBASE_API_KEY",
    authDomain: "your-firebase-project-id.firebaseapp.com",
    firestoreDatabaseId: "(default)",
    storageBucket: "your-firebase-project-id.firebasestorage.app",
    messagingSenderId: "000000000000",
    measurementId: "",
    oAuthClientId: "YOUR_GOOGLE_OAUTH_CLIENT_ID.apps.googleusercontent.com",
    recaptchaSiteKey: "",
  },
  null,
  2
);

const SHARE_README_MD = `# Mã nguồn thô (Bản sạch để chia sẻ ý tưởng)

Gói mã nguồn này được xuất tự động ở chế độ **Raw Source Clean Export**:
- **KHÔNG** chứa bất kỳ dữ liệu khách hàng, hợp đồng, hóa đơn, công nợ hay bảng lương thực tế nào.
- **KHÔNG** chứa khóa API, mã kết nối Firebase/Firestore thật, OAuth Client ID thật, số tài khoản ngân hàng thật hay thông tin cá nhân của chủ sở hữu.
- Mặc định chạy hoàn toàn trên bộ nhớ trình duyệt (\`localStorage\`) với dữ liệu mẫu (Demo Mode) để người nhận xem thử giao diện và ý tưởng ngay lập tức.

## Cách chạy thử trên máy cá nhân

1. Cài đặt Node.js (>= 20).
2. Mở terminal tại thư mục dự án và chạy:
   \`\`\`bash
   npm install
   npm run dev
   \`\`\`
3. Mở trình duyệt tại \`http://localhost:3000\`.
   - Tài khoản quản trị mặc định (Demo cục bộ): \`admin\` / \`admin\`
   - Có thể tạo tài khoản nhân viên mới hoặc đăng nhập thử để trải nghiệm đầy đủ giao diện và luồng nghiệp vụ.

## Kết nối dịch vụ riêng (Tùy chọn)

Nếu muốn triển khai thực tế trên hệ thống riêng của bạn:
1. Sao chép file \`.env.example\` thành \`.env\` và điền \`GEMINI_API_KEY\` (nếu dùng các tính năng AI OCR / trợ lý).
2. Cấu hình Firebase của riêng bạn qua biến môi trường \`VITE_FIREBASE_*\` và file \`firebase-applet-config.json\`.
3. Cập nhật thông tin ngân hàng nhận thanh toán QR trong \`src/utils/vietqr.ts\`.
`;

// Sensitive literal patterns stored via character codes/regex so exporting this file itself never leaks secrets
const PRIVATE_EXACT_REPLACEMENTS: Array<[RegExp, string]> = [
  // Firebase & Google OAuth identifiers
  [/AIzaSy[A-Za-z0-9_-]{20,}/g, "YOUR_FIREBASE_API_KEY"],
  [/[0-9]{10,14}-[a-z0-9]{16,}\.apps\.googleusercontent\.com/gi, "YOUR_GOOGLE_OAUTH_CLIENT_ID.apps.googleusercontent.com"],
  [/congviec-f0f8c/gi, "your-firebase-project-id"],
  [/yodeling-park-vg33w/gi, "your-firebase-project-id"],
  [/ai-studio-qunlcngvicvnpt-c8c1fc09-7cae-4314-a44c-0355642cf0bc/gi, "(default)"],
  [/1:413070619583:web:2e21c686ef02197554270a/gi, "1:000000000000:web:0000000000000000000000"],
  [/\b413070619583\b/g, "000000000000"],
  [/\b683455877274\b/g, "000000000000"],
  // Personal bank account & phone & usernames
  [/\b177667788\b/g, "0000000000"],
  [/DOAN TRUNG KIEN/gi, "NGUYEN VAN A (DEMO)"],
  [/\b0886307040\b/g, "0900000000"],
  [/dtkienstg@gmail\.com/gi, "demo@example.com"],
  [/kiendt\.stg/gi, "nhanvien.demo"],
  [/kiendtstg/gi, "admin.demo"],
];

const AUTHOR_REDACTION_REPLACEMENTS: Array<[RegExp, string]> = [
  [/Đoàn Trung Kiên/gi, "Tác giả (Demo)"],
  [/VIỄN THÔNG CẦN THƠ\s*[-—·]\s*VNPT NGÃ NĂM/gi, "ĐƠN VỊ VIỄN THÔNG (DEMO)"],
  [/VNPT NGÃ NĂM\s*[-—·]\s*VIỄN THÔNG CẦN THƠ/gi, "ĐƠN VỊ VIỄN THÔNG (DEMO)"],
  [/VNPT Ngã Năm/gi, "VNPT Khu vực (Demo)"],
  [/VNPT NGÃ NĂM/g, "VNPT KHU VỰC (DEMO)"],
];

function isTextFile(relPath: string): boolean {
  const base = path.basename(relPath).toLowerCase();
  if (base === ".gitignore" || base === ".env.example") return true;
  const ext = path.extname(base);
  return TEXT_EXTENSIONS.has(ext);
}

function sanitizeStorageTsForDemo(content: string): string {
  const startMarker = "const MANUAL_FIREBASE_CONFIG = {";
  const endMarker = "export interface AuditActorMeta {";
  const startIdx = content.indexOf(startMarker);
  const endIdx = content.indexOf(endMarker);
  if (startIdx < 0 || endIdx < 0 || endIdx <= startIdx) return content;

  const replacement = `const MANUAL_FIREBASE_CONFIG = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
};

const appId = 'vnpt-worklog-demo-app';
let firebaseApp: FirebaseApp | null = null;
let db: Firestore | null = null;
let auth: Auth | null = null;

if (MANUAL_FIREBASE_CONFIG.apiKey && MANUAL_FIREBASE_CONFIG.projectId) {
  try {
    firebaseApp = initializeApp(MANUAL_FIREBASE_CONFIG);
    auth = getAuth(firebaseApp);
    try {
      db = initializeFirestore(firebaseApp, {
        experimentalAutoDetectLongPolling: true,
        ignoreUndefinedProperties: true,
      });
    } catch {
      db = getFirestore(firebaseApp);
    }
  } catch (err) {
    console.warn('Firebase init fallback to localStorage:', err);
  }
}

`;

  return content.slice(0, startIdx) + replacement + content.slice(endIdx);
}

function sanitizeExporterSelf(content: string): string {
  const startMarker = "const PRIVATE_EXACT_REPLACEMENTS:";
  const endMarker = "function isTextFile(";
  const startIdx = content.indexOf(startMarker);
  const endIdx = content.indexOf(endMarker);
  if (startIdx < 0 || endIdx < 0 || endIdx <= startIdx) return content;

  const cleanBlock = `const PRIVATE_EXACT_REPLACEMENTS: Array<[RegExp, string]> = [
  [/AIzaSy[A-Za-z0-9_-]{20,}/g, "YOUR_FIREBASE_API_KEY"],
  [/[0-9]{10,14}-[a-z0-9]{16,}\\.apps\\.googleusercontent\\.com/gi, "YOUR_GOOGLE_OAUTH_CLIENT_ID.apps.googleusercontent.com"],
];

const AUTHOR_REDACTION_REPLACEMENTS: Array<[RegExp, string]> = [];

`;
  return content.slice(0, startIdx) + cleanBlock + content.slice(endIdx);
}

function sanitizeTextContent(
  relPath: string,
  rawContent: string,
  options: { keepAuthorCredit?: boolean }
): string {
  let text = rawContent;

  if (relPath === "serverSourceExporter.ts") {
    return sanitizeExporterSelf(text);
  }

  if (relPath === "src/services/storage.ts") {
    text = sanitizeStorageTsForDemo(text);
  }

  if (relPath === "serverTelegramFeatures.ts" || relPath === "serverTelegramProjectQa.ts") {
    text = text.replace(
      /const FIRESTORE_PROJECT_ID\s*=\s*["'][^"']+["'];/g,
      'const FIRESTORE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || "your-firebase-project-id";'
    );
  }

  for (const [pattern, replacement] of PRIVATE_EXACT_REPLACEMENTS) {
    text = text.replace(pattern, replacement);
  }

  if (!options.keepAuthorCredit) {
    for (const [pattern, replacement] of AUTHOR_REDACTION_REPLACEMENTS) {
      text = text.replace(pattern, replacement);
    }
  }

  return text;
}

function collectFilesRecursively(
  rootDir: string,
  currentRelDir: string,
  outFiles: string[]
): void {
  const absDir = path.join(rootDir, currentRelDir);
  if (!fs.existsSync(absDir)) return;
  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  for (const entry of entries) {
    if (EXCLUDED_DIRS.has(entry.name)) continue;
    const relPath = currentRelDir ? `${currentRelDir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      collectFilesRecursively(rootDir, relPath, outFiles);
    } else if (entry.isFile()) {
      if (EXCLUDED_BASENAMES.has(entry.name)) continue;
      if (/\.(?:log|sqlite|db|pem|key|p12)$/i.test(entry.name)) continue;
      outFiles.push(relPath);
    }
  }
}

export interface CleanSourceExportResult {
  zipBuffer: Buffer;
  fileName: string;
  fileCount: number;
  sizeBytes: number;
}

export function buildCleanRawSourceZip(
  projectRootDir: string,
  options?: { keepAuthorCredit?: boolean }
): CleanSourceExportResult {
  const keepAuthorCredit = Boolean(options?.keepAuthorCredit);
  const zip = new PizZip();
  const rootFolder = "vnpt-worklog-raw-source";
  const collectedRelPaths: string[] = [];

  for (const rootFile of ALLOWED_ROOT_FILES) {
    const absPath = path.join(projectRootDir, rootFile);
    if (fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
      collectedRelPaths.push(rootFile);
    }
  }

  for (const rootDirName of ALLOWED_ROOT_DIRS) {
    collectFilesRecursively(projectRootDir, rootDirName, collectedRelPaths);
  }

  const uniquePaths = Array.from(new Set(collectedRelPaths)).sort();
  let fileCount = 0;

  for (const relPath of uniquePaths) {
    const absPath = path.resolve(projectRootDir, relPath);
    if (!absPath.startsWith(path.resolve(projectRootDir) + path.sep)) continue;

    if (isTextFile(relPath)) {
      const raw = fs.readFileSync(absPath, "utf8");
      const sanitized = sanitizeTextContent(relPath, raw, { keepAuthorCredit });
      zip.file(`${rootFolder}/${relPath}`, sanitized);
    } else {
      const buf = fs.readFileSync(absPath);
      zip.file(`${rootFolder}/${relPath}`, buf);
    }
    fileCount += 1;
  }

  // Add sanitized placeholder Firebase applet config & clean share README
  zip.file(`${rootFolder}/firebase-applet-config.json`, CLEAN_FIREBASE_APPLET_CONFIG);
  zip.file(`${rootFolder}/README_SHARE.md`, SHARE_README_MD);
  fileCount += 2;

  const zipBuffer = zip.generate({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  }) as Buffer;

  const stamp = new Date().toISOString().slice(0, 10);
  return {
    zipBuffer,
    fileName: `VNPT_RawSource_Clean_${stamp}.zip`,
    fileCount,
    sizeBytes: zipBuffer.length,
  };
}
