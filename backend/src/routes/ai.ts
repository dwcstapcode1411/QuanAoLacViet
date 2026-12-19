import { NextFunction, Request, Response, Router } from 'express';
import { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import multer from 'multer';
import { GoogleGenAI, Type } from '@google/genai';
import { pool } from '../config/db';
import { env } from '../config/env';
import { AuthenticatedRequest, optionalAuth, requireAuth } from '../middleware/auth';
import { BodyShape, Gender, SkinUndertone, VariantSize } from '../types/models';
import { saveTryonPhotoToProfile } from '../utils/settings';

const router = Router();

// Strictly in-memory RAM upload only — NEVER write customer photos to disk
const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 8 * 1024 * 1024, // 8 MB max in RAM
    files: 1,
  },
});

function parseOptionalMultipart(req: Request, res: Response, next: NextFunction) {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.includes('multipart/form-data')) {
    next();
    return;
  }
  const handler = memoryUpload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'photo', maxCount: 1 },
  ]);
  handler(req, res, (err: unknown) => {
    if (err) {
      res.status(400).json({
        error:
          'Ảnh tải lên không hợp lệ hoặc vượt quá 8MB. Vui lòng chọn ảnh JPEG/PNG/WebP nhỏ hơn.',
      });
      return;
    }
    next();
  });
}

export interface ExtractedBase64Image {
  mimeType: string;
  data: string;
}

export function extractBase64Data(
  raw?: string | null,
  fallbackMime = 'image/jpeg'
): ExtractedBase64Image | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Relative static assets (/images/products/...svg), HTTP URLs, or SVG paths are handled via text prompt description
  if (
    trimmed.startsWith('/') ||
    /^https?:\/\//i.test(trimmed) ||
    /\.svg(\?.*)?$/i.test(trimmed)
  ) {
    return null;
  }

  const prefixMatch = trimmed.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,([\s\S]+)$/i);
  if (prefixMatch) {
    const rawMime = prefixMatch[1].toLowerCase();
    if (rawMime.includes('svg')) return null;
    const normalizedMime =
      rawMime === 'image/jpg'
        ? 'image/jpeg'
        : rawMime === 'image/png' || rawMime === 'image/webp' || rawMime === 'image/jpeg'
        ? rawMime
        : 'image/jpeg';
    const cleanData = prefixMatch[2].replace(/\s+/g, '');
    return cleanData ? { mimeType: normalizedMime, data: cleanData } : null;
  }

  const cleanRaw = trimmed.replace(/\s+/g, '');
  if (cleanRaw.length < 32 || /[^A-Za-z0-9+/=]/.test(cleanRaw)) {
    return null;
  }
  const safeMime =
    fallbackMime.toLowerCase() === 'image/jpg' ? 'image/jpeg' : fallbackMime.toLowerCase();
  return { mimeType: safeMime, data: cleanRaw };
}

const VALID_UNDERTONES: SkinUndertone[] = ['WARM', 'COOL', 'NEUTRAL'];
const VALID_BODY_SHAPES: BodyShape[] = [
  'HOURGLASS',
  'PEAR',
  'RECTANGLE',
  'INVERTED_TRIANGLE',
  'APPLE',
];
const VALID_SIZES: VariantSize[] = ['S', 'M', 'L', 'XL', 'Freesize'];

function normalizeUndertone(val: unknown): SkinUndertone | null {
  if (typeof val !== 'string') return null;
  const up = val.trim().toUpperCase();
  return VALID_UNDERTONES.includes(up as SkinUndertone) ? (up as SkinUndertone) : null;
}

function normalizeBodyShape(val: unknown): BodyShape | null {
  if (typeof val !== 'string') return null;
  const up = val.trim().toUpperCase();
  return VALID_BODY_SHAPES.includes(up as BodyShape) ? (up as BodyShape) : null;
}

function normalizeSize(val: unknown): VariantSize | null {
  if (typeof val !== 'string') return null;
  const up = val.trim().toUpperCase();
  return VALID_SIZES.includes(up as VariantSize) ? (up as VariantSize) : null;
}

function inferUndertoneFromQuestionnaire(params: {
  skin_undertone?: unknown;
  vein_color?: string;
  jewelry_tone?: string;
}): SkinUndertone {
  const explicit = normalizeUndertone(params.skin_undertone);
  if (explicit) return explicit;
  let warmScore = 0;
  let coolScore = 0;
  if (params.vein_color === 'GREEN') warmScore += 2;
  if (params.vein_color === 'BLUE_PURPLE') coolScore += 2;
  if (params.jewelry_tone === 'GOLD') warmScore += 1;
  if (params.jewelry_tone === 'SILVER') coolScore += 1;
  if (warmScore > coolScore) return 'WARM';
  if (coolScore > warmScore) return 'COOL';
  return 'NEUTRAL';
}

function inferBodyShapeFromQuestionnaire(params: {
  body_shape?: unknown;
  shoulder_vs_hip?: string;
  waist_definition?: string;
}): BodyShape {
  const explicit = normalizeBodyShape(params.body_shape);
  if (explicit) return explicit;
  if (params.shoulder_vs_hip === 'HIPS_WIDER') return 'PEAR';
  if (params.shoulder_vs_hip === 'SHOULDERS_WIDER') return 'INVERTED_TRIANGLE';
  if (params.waist_definition === 'FULL_MIDSECTION') return 'APPLE';
  if (
    params.waist_definition === 'DEFINED' &&
    params.shoulder_vs_hip === 'BALANCED'
  ) {
    return 'HOURGLASS';
  }
  return 'RECTANGLE';
}

function computeSizeByBmi(
  heightCm?: number | null,
  weightKg?: number | null,
  gender?: Gender
): { size: VariantSize; bmi: number | null } {
  const h = heightCm && Number.isFinite(heightCm) && heightCm > 0 ? heightCm : 162;
  const w = weightKg && Number.isFinite(weightKg) && weightKg > 0 ? weightKg : 54;
  const hMeters = h / 100;
  const bmi = Number((w / (hMeters * hMeters)).toFixed(1));

  if (gender === 'MALE') {
    if (w < 58 && h < 170 && bmi < 21.5) return { size: 'S', bmi };
    if (w < 68 && h < 177 && bmi < 23.5) return { size: 'M', bmi };
    if (w < 79 && h < 184 && bmi < 26.0) return { size: 'L', bmi };
    return { size: 'XL', bmi };
  }

  if (w < 47 && h < 160 && bmi < 20.0) return { size: 'S', bmi };
  if (w < 56 && h < 168 && bmi < 22.5) return { size: 'M', bmi };
  if (w < 66 && h < 174 && bmi < 25.5) return { size: 'L', bmi };
  return { size: 'XL', bmi };
}

const UNDERTONE_ADVICE: Record<SkinUndertone, string> = {
  WARM: 'Tông da Ấm (Warm Undertone) rất rạng rỡ với sắc Đỏ Son, Vàng Hoàng Bào, Vàng Nghệ, Nâu Trầm và Xanh Rêu.',
  COOL: 'Tông da Lạnh (Cool Undertone) tỏa sáng cùng các gam Xanh Lam Huế, Hồng Sen, Xanh Ngọc, Chàm Cổ và Đen Tuyền.',
  NEUTRAL:
    'Tông da Trung Tính (Neutral Undertone) hài hòa linh hoạt với hầu hết bảng màu di sản từ Trắng Ngà, Be Cát đến Đỏ Đô.',
};

const BODY_SHAPE_ADVICE: Record<BodyShape, string> = {
  HOURGLASS:
    'Dáng Đồng Hồ Cát tôn nét hài hòa qua Áo Tấc, Áo Dài Ngũ Thân chiết nhẹ eo hoặc Nhật Bình cổ chữ nhật.',
  PEAR: 'Dáng Quả Lê cân đối đẹp nhất với phần cổ áo tinh xảo như Nhật Bình, Áo Bà Ba thêu tay phối Chân Váy Đụp xòe nhẹ.',
  RECTANGLE:
    'Dáng Thước Kẻ hợp Áo Dài Cách Tân dáng suông, Chân Váy Đụp buộc dải lụa tạo điểm nhấn eo và Sơ Mi Đũi cổ tàu.',
  INVERTED_TRIANGLE:
    'Dáng Tam Giác Ngược trở nên mềm mại khi chọn Quần Ống Rộng Lụa Lĩnh hoặc Chân Váy Đụp phối áo tối giản.',
  APPLE:
    'Dáng Quả Táo thanh thoát với Áo Dài dáng suông họa tiết dọc, Áo Tấc tay thụng rủ tự nhiên và gam màu trầm ấm.',
};

const OCCASION_CATEGORY_BOOST: Record<string, string[]> = {
  'Lễ hội/Truyền thống': ['co-phuc-ao-dai'],
  'Chụp kỷ yếu': ['co-phuc-ao-dai', 'quan-vay-moc'],
  'Đi học/Đi làm': ['ao-ung-dung', 'quan-vay-moc'],
  'Dạo phố': ['ao-ung-dung', 'quan-vay-moc', 'co-phuc-ao-dai'],
};

interface GeminiVisionResult {
  undertone: SkinUndertone;
  body_shape: BodyShape;
  face_shape: string;
  recommended_size: VariantSize;
  personal_analysis: string;
  model_used: string;
}

async function analyzeWithGeminiVision(params: {
  base64Data: string;
  mimeType: string;
  heightCm?: number | null;
  weightKg?: number | null;
  occasion: string;
  intent: 'BUY' | 'RENT';
  gender: Gender;
}): Promise<GeminiVisionResult> {
  const apiKey = env.geminiApiKey.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY chưa được cấu hình.');
  }

  const ai = new GoogleGenAI({ apiKey });
  const candidateModels = Array.from(
    new Set([
      env.geminiModel || 'gemini-3.5-flash-lite',
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash',
      'gemini-2.5-flash',
    ])
  );

  const promptText = `Bạn là Chuyên gia Tư vấn Thời trang & Cổ phục Việt của thương hiệu Quần Áo Lạc Việt.
Hãy quan sát bức ảnh khách hàng cung cấp và phân tích kết hợp thông tin bổ sung sau:
- Dịp mặc: ${params.occasion}
- Nhu cầu: ${params.intent === 'RENT' ? 'Thuê trang phục' : 'Mua trang phục'}
- Giới tính: ${params.gender}
- Chiều cao: ${params.heightCm ? `${params.heightCm} cm` : 'Chưa cung cấp (hãy ước lượng hợp lý)'}
- Cân nặng: ${params.weightKg ? `${params.weightKg} kg` : 'Chưa cung cấp (hãy ước lượng hợp lý)'}

Yêu cầu trả về đúng định dạng JSON với các trường:
1. undertone: một trong "WARM", "COOL", "NEUTRAL".
2. body_shape: một trong "HOURGLASS", "PEAR", "RECTANGLE", "INVERTED_TRIANGLE", "APPLE".
3. face_shape: tên hình dáng khuôn mặt bằng tiếng Việt ngắn gọn (ví dụ: "Trái xoan", "Tròn", "Vuông", "Dài", "Trái tim").
4. recommended_size: một trong "S", "M", "L", "XL".
5. personal_analysis: 2-3 câu nhận xét tinh tế, lịch sự bằng tiếng Việt về sắc da, tỷ lệ vóc dáng, khuôn mặt và gợi ý phom cổ áo, màu sắc, chất liệu Việt phù hợp với dịp "${params.occasion}".`;

  let lastError: unknown;
  for (const modelName of candidateModels) {
    try {
      const response = await ai.models.generateContent({
        model: modelName,
        contents: [
          {
            role: 'user',
            parts: [
              { text: promptText },
              {
                inlineData: {
                  mimeType: params.mimeType,
                  data: params.base64Data,
                },
              },
            ],
          },
        ],
        config: {
          temperature: 0.35,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              undertone: {
                type: Type.STRING,
                enum: ['WARM', 'COOL', 'NEUTRAL'],
              },
              body_shape: {
                type: Type.STRING,
                enum: [
                  'HOURGLASS',
                  'PEAR',
                  'RECTANGLE',
                  'INVERTED_TRIANGLE',
                  'APPLE',
                ],
              },
              face_shape: { type: Type.STRING },
              recommended_size: {
                type: Type.STRING,
                enum: ['S', 'M', 'L', 'XL'],
              },
              personal_analysis: { type: Type.STRING },
            },
            required: [
              'undertone',
              'body_shape',
              'face_shape',
              'recommended_size',
              'personal_analysis',
            ],
          },
        },
      });

      const rawText = (response.text || '').trim();
      const parsed = JSON.parse(rawText) as {
        undertone?: string;
        body_shape?: string;
        face_shape?: string;
        recommended_size?: string;
        personal_analysis?: string;
      };

      return {
        undertone: normalizeUndertone(parsed.undertone) || 'NEUTRAL',
        body_shape: normalizeBodyShape(parsed.body_shape) || 'HOURGLASS',
        face_shape: (parsed.face_shape || 'Trái xoan').trim(),
        recommended_size: normalizeSize(parsed.recommended_size) || 'M',
        personal_analysis:
          (parsed.personal_analysis || '').trim() ||
          `${UNDERTONE_ADVICE[normalizeUndertone(parsed.undertone) || 'NEUTRAL']} ${
            BODY_SHAPE_ADVICE[normalizeBodyShape(parsed.body_shape) || 'HOURGLASS']
          }`,
        model_used: modelName,
      };
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const status = (err as { status?: number })?.status;
      // Retry next candidate model only on model-not-found (404)
      if (status === 404 || msg.includes('NOT_FOUND') || msg.includes('no longer available')) {
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Gemini Vision failed.');
}

function buildOutfitReason(params: {
  itemName: string;
  material: string | null;
  color: string;
  size: VariantSize;
  undertone: SkinUndertone;
  bodyShape: BodyShape;
  occasion: string;
  intent: 'BUY' | 'RENT';
}): string {
  const toneText =
    params.undertone === 'WARM'
      ? 'tông da Ấm'
      : params.undertone === 'COOL'
      ? 'tông da Lạnh'
      : 'tông da Trung Tính';
  const matPart = params.material ? ` trên nền ${params.material}` : '';
  const intentLabel =
    params.intent === 'RENT' ? 'sẵn sàng cho thuê tại shop & giao tận nơi' : 'phù hợp mặc bền lâu';
  return `Sắc ${params.color}${matPart} hài hòa ${toneText}, tôn dáng cho dịp ${params.occasion}, chuẩn size ${params.size} (${intentLabel}).`;
}

router.post(
  '/recommend',
  parseOptionalMultipart,
  optionalAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    let imageBuffer: Buffer | null = null;
    let base64Data: string | null = null;

    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const resolvedIntent: 'BUY' | 'RENT' =
        String(body.intent || '').toUpperCase() === 'RENT' ? 'RENT' : 'BUY';
      const resolvedGender: Gender =
        String(body.gender || '').toUpperCase() === 'MALE'
          ? 'MALE'
          : String(body.gender || '').toUpperCase() === 'OTHER'
          ? 'OTHER'
          : 'FEMALE';
      const occasion =
        (typeof body.occasion === 'string' && body.occasion.trim()) ||
        (resolvedIntent === 'RENT' ? 'Lễ hội/Truyền thống' : 'Dạo phố');

      const parsedHeight =
        body.height_cm !== undefined && body.height_cm !== '' && body.height_cm !== null
          ? Number(body.height_cm)
          : null;
      const parsedWeight =
        body.weight_kg !== undefined && body.weight_kg !== '' && body.weight_kg !== null
          ? Number(body.weight_kg)
          : null;

      const manualUndertone = normalizeUndertone(
        body.manual_undertone ?? body.skin_undertone
      );
      const manualBodyShape = normalizeBodyShape(
        body.manual_body_shape ?? body.body_shape
      );
      const manualFaceShape =
        typeof body.face_shape === 'string' && body.face_shape.trim()
          ? body.face_shape.trim()
          : null;
      const saveToProfile =
        body.save_to_profile !== false && String(body.save_to_profile) !== 'false';

      // Extract image purely inside RAM
      const filesMap = req.files as
        | { [fieldname: string]: Express.Multer.File[] }
        | undefined;
      const uploadedFile = filesMap?.image?.[0] || filesMap?.photo?.[0] || null;
      let mimeType = 'image/jpeg';

      if (uploadedFile && uploadedFile.buffer?.length) {
        imageBuffer = uploadedFile.buffer;
        mimeType = uploadedFile.mimetype === 'image/jpg' ? 'image/jpeg' : uploadedFile.mimetype || 'image/jpeg';
        base64Data = imageBuffer.toString('base64');
      } else {
        const rawB64 =
          (typeof body.image_base64 === 'string' && body.image_base64) ||
          (typeof body.imageBase64 === 'string' && body.imageBase64) ||
          (typeof body.profile_photo === 'string' && body.profile_photo) ||
          (typeof body.photo_base64 === 'string' && body.photo_base64) ||
          '';
        const extracted = extractBase64Data(rawB64);
        if (extracted) {
          mimeType = extracted.mimeType;
          base64Data = extracted.data;
        }
      }

      const bmiResult = computeSizeByBmi(parsedHeight, parsedWeight, resolvedGender);

      let analysisSource: 'GEMINI_VISION' | 'BMI_FALLBACK' = 'BMI_FALLBACK';
      let geminiModelUsed: string | null = null;
      let fallbackNotice: string | null = null;

      let detectedUndertone: SkinUndertone = inferUndertoneFromQuestionnaire({
        skin_undertone: manualUndertone,
        vein_color: typeof body.vein_color === 'string' ? body.vein_color : undefined,
        jewelry_tone: typeof body.jewelry_tone === 'string' ? body.jewelry_tone : undefined,
      });
      let detectedBodyShape: BodyShape = inferBodyShapeFromQuestionnaire({
        body_shape: manualBodyShape,
        shoulder_vs_hip:
          typeof body.shoulder_vs_hip === 'string' ? body.shoulder_vs_hip : undefined,
        waist_definition:
          typeof body.waist_definition === 'string' ? body.waist_definition : undefined,
      });
      let faceShape = manualFaceShape || 'Trái xoan (Cân đối)';
      let idealSize: VariantSize = bmiResult.size;
      let personalAnalysis = `${UNDERTONE_ADVICE[detectedUndertone]} ${
        BODY_SHAPE_ADVICE[detectedBodyShape]
      } Với dịp ${occasion}, bạn sẽ rất nổi bật trong chất liệu Lụa Tơ Tằm, Đũi Nam Cao hoặc Gấm truyền thống size ${idealSize}.`;

      if (base64Data && env.geminiApiKey.trim()) {
        try {
          const vision = await analyzeWithGeminiVision({
            base64Data,
            mimeType,
            heightCm: parsedHeight,
            weightKg: parsedWeight,
            occasion,
            intent: resolvedIntent,
            gender: resolvedGender,
          });
          analysisSource = 'GEMINI_VISION';
          geminiModelUsed = vision.model_used;
          detectedUndertone = vision.undertone;
          detectedBodyShape = vision.body_shape;
          faceShape = vision.face_shape;
          // If customer gave explicit measurements, respect BMI-calculated size when reasonable, else Gemini size
          idealSize =
            parsedHeight && parsedWeight ? bmiResult.size : vision.recommended_size;
          personalAnalysis = vision.personal_analysis;
        } catch (aiErr) {
          console.warn(
            '[AI/GEMINI_FALLBACK]',
            aiErr instanceof Error ? aiErr.message : aiErr
          );
          fallbackNotice =
            'AI Vision tạm thời bận, hệ thống đã tự động tính toán kích cỡ theo chỉ số BMI & thông số sắc da để gợi ý ngay.';
        }
      } else if (base64Data && !env.geminiApiKey.trim()) {
        fallbackNotice =
          'Chế độ tính toán nhanh theo BMI & quy tắc phối đồ Lạc Việt (chưa cấu hình GEMINI_API_KEY).';
      }

      // Immediately release in-memory image buffers after Gemini analysis
      imageBuffer = null;
      base64Data = null;
      if (uploadedFile) {
        uploadedFile.buffer = Buffer.alloc(0);
      }

      // Apply manual overrides cleanly if customer refined undertone / body shape
      if (manualUndertone) {
        detectedUndertone = manualUndertone;
      }
      if (manualBodyShape) {
        detectedBodyShape = manualBodyShape;
      }
      if (manualUndertone || manualBodyShape) {
        personalAnalysis = `${UNDERTONE_ADVICE[detectedUndertone]} ${
          BODY_SHAPE_ADVICE[detectedBodyShape]
        } Gợi ý tinh chỉnh riêng cho dịp ${occasion} với size đề xuất ${idealSize}.`;
      }

      interface VariantCandidateRow extends RowDataPacket {
        id: number;
        product_id: number;
        sku: string;
        color: string;
        size: VariantSize;
        available_qty: number;
        body_shape_tags: string | null;
        undertone_tags: string | null;
        qr_token: string;
        variant_image_url: string | null;
        product_name: string;
        sku_prefix: string;
        listing_type: 'SALE_ONLY' | 'RENT_ONLY' | 'BOTH';
        base_price: number;
        rental_price_per_day: number;
        deposit_amount: number;
        material: string | null;
        cultural_story: string | null;
        product_image_url: string | null;
        category_name: string;
        category_slug: string;
      }

      const listingTypes =
        resolvedIntent === 'RENT' ? `('RENT_ONLY', 'BOTH')` : `('SALE_ONLY', 'BOTH')`;

      const [rows] = await pool.query<VariantCandidateRow[]>(
        `SELECT pv.*, pv.image_url AS variant_image_url,
                p.name AS product_name, p.sku_prefix, p.listing_type,
                p.base_price, p.rental_price_per_day, p.deposit_amount,
                p.material, p.cultural_story, p.image_url AS product_image_url,
                c.name AS category_name, c.slug AS category_slug
         FROM product_variants pv
         JOIN products p ON p.id = pv.product_id
         JOIN categories c ON c.id = p.category_id
         WHERE p.is_active = TRUE
           AND p.listing_type IN ${listingTypes}
           AND pv.available_qty > 0`
      );

      // Load all active colors per product so AI cards can switch color for Try-On
      const [allColorRows] = await pool.query<RowDataPacket[]>(
        `SELECT pv.product_id, pv.color, COALESCE(MAX(pv.image_url), MAX(p.image_url)) AS color_image_url
         FROM product_variants pv
         JOIN products p ON p.id = pv.product_id
         WHERE p.is_active = TRUE AND pv.available_qty > 0
         GROUP BY pv.product_id, pv.color
         ORDER BY pv.product_id ASC, MIN(pv.id) ASC`
      );
      const colorsByProduct = new Map<number, Array<{ color: string; image_url: string | null }>>();
      for (const cr of allColorRows) {
        const list = colorsByProduct.get(Number(cr.product_id)) ?? [];
        list.push({ color: String(cr.color), image_url: cr.color_image_url || null });
        colorsByProduct.set(Number(cr.product_id), list);
      }

      const sizeOrder: VariantSize[] = ['S', 'M', 'L', 'XL'];
      const idealIdx = sizeOrder.indexOf(idealSize);
      const preferredCats = OCCASION_CATEGORY_BOOST[occasion] || [];

      const scoreVariant = (v: VariantCandidateRow) => {
        const bodyTags = String(v.body_shape_tags || '').split(',');
        const toneTags = String(v.undertone_tags || '').split(',');
        const reasons: string[] = [];
        let score = 0;

        if (bodyTags.includes(detectedBodyShape)) {
          score += 36;
          reasons.push(`Tôn dáng ${detectedBodyShape}`);
        }
        if (toneTags.includes(detectedUndertone)) {
          score += 32;
          reasons.push(`Hợp sắc da ${detectedUndertone}`);
        }
        const vSizeIdx = sizeOrder.indexOf(v.size);
        if (v.size === 'Freesize') {
          score += 20;
          reasons.push('Freesize dễ vừa vóc dáng');
        } else if (v.size === idealSize) {
          score += 24;
          reasons.push(`Chuẩn size ${idealSize}`);
        } else if (idealIdx >= 0 && vSizeIdx >= 0 && Math.abs(vSizeIdx - idealIdx) === 1) {
          score += 9;
        }
        if (preferredCats.includes(v.category_slug)) {
          score += 8;
          reasons.push(`Hợp dịp ${occasion}`);
        }

        const outfitReason = buildOutfitReason({
          itemName: v.product_name,
          material: v.material,
          color: v.color,
          size: v.size,
          undertone: detectedUndertone,
          bodyShape: detectedBodyShape,
          occasion,
          intent: resolvedIntent,
        });

        const resolvedImage = v.variant_image_url || v.product_image_url || null;

        return {
          ...v,
          image_url: resolvedImage,
          available_colors: colorsByProduct.get(Number(v.product_id)) ?? [
            { color: v.color, image_url: resolvedImage },
          ],
          match_score: Math.min(99, Math.max(55, score)),
          match_reasons: reasons.length > 0 ? reasons : ['Sẵn sàng tại kho Lạc Việt'],
          outfit_reason: outfitReason,
        };
      };

      const garmentCandidates = rows
        .filter((r) => r.category_slug !== 'phu-kien-thu-cong')
        .map(scoreVariant)
        .sort(
          (a, b) =>
            b.match_score - a.match_score ||
            Number(b.available_qty) - Number(a.available_qty)
        );

      const fallbackGarments = rows
        .map(scoreVariant)
        .sort(
          (a, b) =>
            b.match_score - a.match_score ||
            Number(b.available_qty) - Number(a.available_qty)
        );

      const mainOutfits: ReturnType<typeof scoreVariant>[] = [];
      const seenProductIds = new Set<number>();
      for (const item of garmentCandidates) {
        if (!seenProductIds.has(item.product_id)) {
          mainOutfits.push(item);
          seenProductIds.add(item.product_id);
        }
        if (mainOutfits.length >= 3) break;
      }
      if (mainOutfits.length < 3) {
        for (const item of fallbackGarments) {
          if (!seenProductIds.has(item.product_id)) {
            mainOutfits.push(item);
            seenProductIds.add(item.product_id);
          }
          if (mainOutfits.length >= 3) break;
        }
      }

      // Cross-sell: 1 handmade SALE_ONLY accessory in stock
      const [accRows] = await pool.query<VariantCandidateRow[]>(
        `SELECT pv.*, pv.image_url AS variant_image_url,
                p.name AS product_name, p.sku_prefix, p.listing_type,
                p.base_price, p.rental_price_per_day, p.deposit_amount,
                p.material, p.cultural_story, p.image_url AS product_image_url,
                c.name AS category_name, c.slug AS category_slug
         FROM product_variants pv
         JOIN products p ON p.id = pv.product_id
         JOIN categories c ON c.id = p.category_id
         WHERE p.is_active = TRUE
           AND p.listing_type = 'SALE_ONLY'
           AND pv.available_qty > 0
         ORDER BY (c.slug = 'phu-kien-thu-cong') DESC, pv.available_qty DESC`
      );

      const accessoryCandidates = accRows
        .filter((a) => !seenProductIds.has(a.product_id))
        .map(scoreVariant)
        .sort((a, b) => {
          const aIsAcc = a.category_slug === 'phu-kien-thu-cong' ? 1 : 0;
          const bIsAcc = b.category_slug === 'phu-kien-thu-cong' ? 1 : 0;
          if (bIsAcc !== aIsAcc) return bIsAcc - aIsAcc;
          return (
            b.match_score - a.match_score ||
            Number(b.available_qty) - Number(a.available_qty)
          );
        });

      const accessory = accessoryCandidates[0]
        ? {
            ...accessoryCandidates[0],
            pairing_note: `Phụ kiện thủ công ${accessoryCandidates[0].product_name} (${accessoryCandidates[0].color}) phối kèm set giúp hoàn thiện tổng thể ${occasion}.`,
          }
        : null;

      const recommendedIds = [
        ...mainOutfits.map((p) => p.id),
        ...(accessory ? [accessory.id] : []),
      ];

      // Only text metadata & IDs saved — zero images ever persisted
      const [logRes] = await pool.query<ResultSetHeader>(
        `INSERT INTO ai_analysis_logs
          (user_id, intent, detected_undertone, detected_body_shape, recommended_variant_ids)
         VALUES (?, ?, ?, ?, ?)`,
        [
          req.user?.userId ?? null,
          resolvedIntent,
          detectedUndertone,
          detectedBodyShape,
          JSON.stringify(recommendedIds),
        ]
      );

      if (req.user && saveToProfile) {
        await pool.query(
          `INSERT INTO customer_profiles
            (user_id, gender, height_cm, weight_kg, skin_undertone, body_shape, preferred_size)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             gender = COALESCE(VALUES(gender), gender),
             height_cm = COALESCE(VALUES(height_cm), height_cm),
             weight_kg = COALESCE(VALUES(weight_kg), weight_kg),
             skin_undertone = VALUES(skin_undertone),
             body_shape = VALUES(body_shape),
             preferred_size = VALUES(preferred_size)`,
          [
            req.user.userId,
            resolvedGender,
            parsedHeight,
            parsedWeight,
            detectedUndertone,
            detectedBodyShape,
            idealSize,
          ]
        );
      }

      const saveNewPhotoToProfile =
        req.user &&
        (body.save_new_photo_to_profile === true ||
          String(body.save_new_photo_to_profile) === 'true');

      if (saveNewPhotoToProfile && base64Data) {
        const dataUrl = `data:${mimeType};base64,${base64Data}`;
        await saveTryonPhotoToProfile(req.user!.userId, dataUrl);
      }

      // Explicitly release raw customer photo bytes from RAM
      imageBuffer = null;
      base64Data = null;

      res.json({
        log_id: logRes.insertId,
        intent: resolvedIntent,
        occasion,
        analysis_source: analysisSource,
        model_used: geminiModelUsed,
        fallback_notice: fallbackNotice,
        bmi: bmiResult.bmi,
        detected_undertone: detectedUndertone,
        detected_body_shape: detectedBodyShape,
        face_shape: faceShape,
        recommended_size: idealSize,
        personal_analysis: personalAnalysis,
        privacy_note: saveNewPhotoToProfile
          ? 'Ảnh đã được phân tích trên RAM và lưu bản nén vào Thư viện ảnh Thử đồ AI trong Hồ sơ cá nhân của bạn.'
          : 'Ảnh khuôn mặt & dáng người chỉ xử lý trực tiếp trên RAM để AI phân tích và đã được giải phóng tức thì, không lưu xuống ổ cứng hay CSDL.',
        advice: {
          undertone_note: UNDERTONE_ADVICE[detectedUndertone],
          body_shape_note: BODY_SHAPE_ADVICE[detectedBodyShape],
          intent_note:
            resolvedIntent === 'RENT'
              ? 'Ưu tiên các mẫu Cổ phục & Áo dài sẵn sàng cho thuê tại cửa hàng.'
              : 'Ưu tiên trang phục chất liệu Việt phù hợp mặc thường ngày & giữ làm kỷ niệm.',
        },
        recommendations: mainOutfits,
        accessory,
      });
    } catch (err) {
      imageBuffer = null;
      base64Data = null;
      console.error('[AI/RECOMMEND]', err);
      res.status(500).json({ error: 'Không thể chạy phân tích AI Stylist lúc này.' });
    }
  }
);

function parseGeminiErrorDetails(err: unknown): {
  httpStatus: number;
  rawStatus?: number;
  rawMessage: string;
  userMessage: string;
} {
  const errObj = err as { status?: number; code?: number; message?: string };
  const rawStatus = Number(errObj?.status || errObj?.code || 0) || undefined;
  const rawMessage = err instanceof Error ? err.message : String(err || 'Unknown Gemini error');
  const lower = rawMessage.toLowerCase();

  if (
    rawStatus === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate-limit') ||
    lower.includes('limit: 0')
  ) {
    return {
      httpStatus: 429,
      rawStatus,
      rawMessage,
      userMessage:
        'GEMINI_API_KEY đã hết hạn mức trong ngày hoặc gói Free Tier chưa hỗ trợ tạo ảnh (limit = 0). Vui lòng kiểm tra hạn mức / bật Billing trên Google AI Studio.',
    };
  }

  if (
    rawStatus === 401 ||
    rawStatus === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied')
  ) {
    return {
      httpStatus: 401,
      rawStatus,
      rawMessage,
      userMessage: 'GEMINI_API_KEY không hợp lệ hoặc đã bị từ chối quyền truy cập.',
    };
  }

  if (
    rawStatus === 400 ||
    lower.includes('invalid_argument') ||
    lower.includes('unable to process input image') ||
    lower.includes('unsupported mime')
  ) {
    return {
      httpStatus: 400,
      rawStatus,
      rawMessage,
      userMessage:
        'Ảnh đầu vào không hợp lệ hoặc chưa đúng định dạng JPEG/PNG/WebP. Vui lòng chọn ảnh rõ nét khác.',
    };
  }

  if (rawStatus === 404 || lower.includes('not_found') || lower.includes('is not found')) {
    return {
      httpStatus: 502,
      rawStatus,
      rawMessage,
      userMessage:
        'Model ghép ảnh AI hiện không khả dụng trên phiên bản Gemini API hiện tại. Vui lòng thử lại sau.',
    };
  }

  return {
    httpStatus: 502,
    rawStatus,
    rawMessage,
    userMessage: `Lỗi từ dịch vụ AI Gemini: ${rawMessage.slice(0, 180)}`,
  };
}

router.post(
  '/try-on',
  parseOptionalMultipart,
  optionalAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    let customerBuffer: Buffer | null = null;
    let customerBase64: string | null = null;
    let garmentBase64: string | null = null;

    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const productId = Number(body.product_id);
      if (!Number.isFinite(productId) || productId <= 0) {
        res.status(400).json({ error: 'Vui lòng chọn sản phẩm cần ghép ảnh mặc thử.' });
        return;
      }

      const filesMap = req.files as
        | { [fieldname: string]: Express.Multer.File[] }
        | undefined;
      const uploadedFile = filesMap?.image?.[0] || filesMap?.photo?.[0] || null;
      let customerMime = 'image/jpeg';

      if (uploadedFile && uploadedFile.buffer?.length) {
        customerBuffer = uploadedFile.buffer;
        const rawMime = (uploadedFile.mimetype || 'image/jpeg').toLowerCase();
        if (rawMime.includes('svg')) {
          res.status(400).json({ error: 'Ảnh khách hàng phải là JPEG, PNG hoặc WebP (không hỗ trợ SVG).' });
          return;
        }
        customerMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
        customerBase64 = customerBuffer.toString('base64');
      } else {
        const rawCustomer =
          (typeof body.image_base64 === 'string' && body.image_base64) ||
          (typeof body.imageBase64 === 'string' && body.imageBase64) ||
          (typeof body.profile_photo === 'string' && body.profile_photo) ||
          (typeof body.photo_base64 === 'string' && body.photo_base64) ||
          (typeof body.customer_image === 'string' && body.customer_image) ||
          '';
        if (rawCustomer.trim()) {
          const parsed = extractBase64Data(rawCustomer);
          if (!parsed) {
            res.status(400).json({
              error: 'Ảnh khách hàng không hợp lệ hoặc sai định dạng Base64 (yêu cầu JPEG/PNG/WebP).',
            });
            return;
          }
          customerMime = parsed.mimeType;
          customerBase64 = parsed.data;
        }
      }

      if (!customerBase64) {
        res.status(400).json({
          error: 'Vui lòng tải ảnh chân dung/toàn thân hoặc chọn ảnh từ Hồ sơ cá nhân để ghép mặc thử.',
        });
        return;
      }

      if (!env.geminiApiKey.trim()) {
        res.status(503).json({
          error: 'Tính năng ghép ảnh mặc thử AI chưa được cấu hình GEMINI_API_KEY trên máy chủ.',
        });
        return;
      }

      const [productRows] = await pool.query<RowDataPacket[]>(
        `SELECT p.*, c.name AS category_name
         FROM products p
         JOIN categories c ON c.id = p.category_id
         WHERE p.id = ? AND p.is_active = TRUE
         LIMIT 1`,
        [productId]
      );
      if (productRows.length === 0) {
        res.status(404).json({ error: 'Không tìm thấy sản phẩm để mặc thử.' });
        return;
      }

      const product = productRows[0];
      const [variantRows] = await pool.query<RowDataPacket[]>(
        `SELECT id, color, size, image_url, available_qty
         FROM product_variants
         WHERE product_id = ?
         ORDER BY FIELD(size, 'S', 'M', 'L', 'XL', 'Freesize'), id ASC`,
        [productId]
      );

      const requestedColor = typeof body.color === 'string' ? body.color.trim() : '';
      const matchedVariant =
        variantRows.find(
          (v) => requestedColor && String(v.color).trim().toLowerCase() === requestedColor.toLowerCase()
        ) ||
        variantRows.find((v) => v.image_url) ||
        variantRows[0] ||
        null;

      const chosenColor = requestedColor || matchedVariant?.color || 'Mặc định';
      const garmentImageSource: string | null =
        matchedVariant?.image_url || product.image_url || null;
      const garmentInline = extractBase64Data(garmentImageSource);
      if (garmentInline) {
        garmentBase64 = garmentInline.data;
      }

      const saveNewPhotoToProfile =
        req.user &&
        (body.save_new_photo_to_profile === true ||
          String(body.save_new_photo_to_profile) === 'true');
      if (saveNewPhotoToProfile) {
        await saveTryonPhotoToProfile(
          req.user!.userId,
          `data:${customerMime};base64,${customerBase64}`
        );
      }

      const garmentPromptPart = garmentInline
        ? `Ảnh thứ hai là ảnh thật của trang phục "${product.name}" (danh mục: ${product.category_name}, màu sắc: "${chosenColor}", chất liệu: "${product.material || 'vải truyền thống Việt Nam'}"). Hãy giữ đúng kiểu dáng, hoa văn, đường cắt may, màu sắc và phom cổ áo của mẫu trang phục trong ảnh sản phẩm.`
        : `Trang phục cần ghép cho khách hàng mặc: "${product.name}" (danh mục: ${product.category_name}), màu chủ đạo "${chosenColor}", chất liệu "${product.material || 'vải Việt Nam truyền thống'}". Thiết kế & hoa văn chi tiết: ${product.cultural_story || 'Trang phục truyền thống & đương đại Việt Nam với đường nét thanh lịch, tinh tế'}.`;

      const ai = new GoogleGenAI({ apiKey: env.geminiApiKey });
      const parts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      > = [
        {
          text: [
            'Bạn là nghệ nhân đồ họa & stylist thời trang truyền thống Việt Nam của cửa hàng Quần Áo Lạc Việt.',
            'Nhiệm vụ: Tạo một bức ảnh chân thực (photorealistic virtual try-on) ghép người khách hàng ở Ảnh 1 mặc bộ trang phục Việt Nam được chỉ định.',
            'Yêu cầu BẮT BUỘC:',
            '1. Giữ nguyên hoàn toàn khuôn mặt, đường nét, làn da, kiểu tóc, biểu cảm và tỷ lệ vóc dáng tự nhiên của người trong Ảnh 1.',
            garmentPromptPart,
            `2. Thể hiện chân thực sắc màu "${chosenColor}" và độ rủ, nếp gấp vải "${product.material || 'vải tự nhiên'}" trên cơ thể khách hàng.`,
            '3. Đặt trong bối cảnh ánh sáng studio dịu nhẹ hoặc không gian di sản Việt Nam trang nhã, ảnh sạch đẹp, tự nhiên, không chèn chữ hay watermark.',
          ].join('\n'),
        },
        {
          inlineData: {
            mimeType: customerMime,
            data: customerBase64,
          },
        },
      ];

      if (garmentInline && garmentBase64) {
        parts.push({
          inlineData: {
            mimeType: garmentInline.mimeType,
            data: garmentBase64,
          },
        });
      }

      const candidateImageModels = [
        'gemini-2.5-flash-image',
        'gemini-2.0-flash-exp-image-generation',
        'gemini-3.1-flash-lite-image',
        'gemini-3.1-flash-image',
      ];

      let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
      let modelUsed = candidateImageModels[0];
      let lastModelError: unknown = null;

      for (const modelName of candidateImageModels) {
        try {
          modelUsed = modelName;
          response = await ai.models.generateContent({
            model: modelName,
            contents: parts,
            config: {
              responseModalities: ['IMAGE', 'TEXT'],
            },
          });
          break;
        } catch (err) {
          lastModelError = err;
          const parsed = parseGeminiErrorDetails(err);
          console.error(`[AI/TRY_ON][${modelName}]`, {
            status: parsed.rawStatus,
            message: parsed.rawMessage,
          });
          const shouldRetry =
            parsed.rawStatus === 404 ||
            parsed.rawStatus === 429 ||
            parsed.httpStatus === 429 ||
            parsed.rawMessage.includes('NOT_FOUND') ||
            parsed.rawMessage.includes('RESOURCE_EXHAUSTED');
          if (!shouldRetry) {
            throw err;
          }
        }
      }

      if (!response) {
        throw lastModelError || new Error('All Gemini image models failed.');
      }

      const responseParts = response.candidates?.[0]?.content?.parts || [];
      let outputImage: string | null = null;
      let outputNote: string | null = null;

      for (const part of responseParts) {
        if (part.inlineData?.data && !outputImage) {
          const outMime = part.inlineData.mimeType || 'image/png';
          outputImage = `data:${outMime};base64,${part.inlineData.data}`;
        } else if (part.text) {
          outputNote = part.text.trim();
        }
      }

      // Immediately clear customer portrait & garment buffers from RAM
      customerBuffer = null;
      customerBase64 = null;
      garmentBase64 = null;

      if (!outputImage) {
        res.status(502).json({
          error:
            outputNote ||
            'AI chưa tạo được ảnh mặc thử cho bức ảnh này. Vui lòng thử ảnh chân dung rõ mặt, đủ sáng.',
        });
        return;
      }

      res.json({
        try_on_image: outputImage,
        product_id: Number(product.id),
        product_name: String(product.name),
        color: chosenColor,
        model_used: modelUsed,
        note: outputNote,
        privacy_note:
          'Ảnh mặc thử được AI tổng hợp trực tiếp trong bộ nhớ RAM và không lưu ảnh gốc lên máy chủ.',
      });
    } catch (err) {
      customerBuffer = null;
      customerBase64 = null;
      garmentBase64 = null;
      const parsed = parseGeminiErrorDetails(err);
      console.error('[AI/TRY_ON][FATAL]', {
        status: parsed.rawStatus,
        message: parsed.rawMessage,
        stack: err instanceof Error ? err.stack : undefined,
      });
      res.status(parsed.httpStatus).json({ error: parsed.userMessage });
    }
  }
);

router.get('/logs', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const isManager =
      req.user!.role === 'ADMIN' ||
      req.user!.role === 'SHOP_MANAGER' ||
      req.user!.role === 'CS_STAFF';
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT al.*, u.full_name, u.email
       FROM ai_analysis_logs al
       LEFT JOIN users u ON u.id = al.user_id
       ${isManager ? '' : 'WHERE al.user_id = ?'}
       ORDER BY al.created_at DESC
       LIMIT 30`,
      isManager ? [] : [req.user!.userId]
    );
    res.json({ logs: rows });
  } catch (err) {
    console.error('[AI/LOGS]', err);
    res.status(500).json({ error: 'Không thể tải lịch sử phân tích AI.' });
  }
});

export default router;
