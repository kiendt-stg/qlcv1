export interface AiCompanyResearchCitation {
  url: string;
  title: string;
}

export interface AiCompanyRecommendedService {
  serviceName: string;
  priority: 'HIGH' | 'MEDIUM';
  reason: string;
  suggestedPitch: string;
}

export interface AiCompanyResearchResult {
  companyName: string;
  taxIdFound: string;
  industry: string;
  location: string;
  scaleEstimate: string;
  summary: string;
  digitalSignals: string[];
  recommendedServices: AiCompanyRecommendedService[];
  zaloOutreachScript: string;
  callOpeningScript: string;
  citations: AiCompanyResearchCitation[];
  rawFallbackMarkdown?: string;
}

export interface AiPosterCopyResult {
  badgeText: string;
  headline: string;
  subheadline: string;
  priceHighlight: string;
  benefits: string[];
  ctaText: string;
  zaloCaption: string;
  recommendedTheme?: string;
}

export interface AiTtsBriefingResult {
  scriptText: string;
  audioBase64: string;
  mimeType: string;
  voice: string;
}

async function postAiJson<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(
      typeof data.error === 'string' && data.error.trim()
        ? data.error.trim()
        : `Lỗi kết nối AI (HTTP ${res.status})`
    );
  }
  return data as T;
}

export async function requestAiCompanyResearch(params: {
  query: string;
  taxId?: string;
  existingServices?: string[];
  availableServices?: string[];
  senderName?: string;
}): Promise<AiCompanyResearchResult> {
  return postAiJson<AiCompanyResearchResult>('/api/ai/company-research', params);
}

export async function requestAiPosterCopy(params: {
  serviceKey: string;
  serviceLabel: string;
  promoMessage?: string;
  targetAudience?: string;
  tone?: string;
  editInstruction?: string;
  previousCopy?: AiPosterCopyResult | null;
  senderName?: string;
  senderPhone?: string;
  unitName?: string;
}): Promise<AiPosterCopyResult> {
  return postAiJson<AiPosterCopyResult>('/api/ai/poster-copy', params);
}

export async function requestAiVoiceTranscribe(params: {
  audioDataUrl: string;
  mimeType?: string;
}): Promise<{ transcript: string }> {
  return postAiJson<{ transcript: string }>('/api/ai/voice-transcribe', params);
}

export async function requestAiTtsBriefing(params: {
  customScript?: string;
  voice?: 'Kore' | 'Puck' | 'Zephyr' | 'Fenrir' | 'Charon';
  speakerStyle?: string;
  senderName?: string;
  contextSummary?: {
    periodLabel?: string;
    billedContractCount?: number;
    unbilledContractCount?: number;
    totalRevenuePreTax?: number;
    totalRevenueAfterTax?: number;
    unpaidDebt?: number;
    unpaidCount?: number;
    monthlyTarget?: number;
    targetProgressPct?: number;
    expiringCount?: number;
    topUrgentItems?: string[];
  };
}): Promise<AiTtsBriefingResult> {
  return postAiJson<AiTtsBriefingResult>('/api/ai/tts-briefing', params);
}
