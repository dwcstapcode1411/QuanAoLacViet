import { Router, Request, Response } from 'express';
import { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool, withTransaction } from '../config/db';
import { AuthenticatedRequest, requireRole } from '../middleware/auth';
import { HttpError } from '../utils/pricing';
import { recordInventoryTransaction, writeAuditLog } from '../utils/settings';

const router = Router();

function toSkuSlug(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .replace(/[^a-zA-Z0-9]+/g, '')
    .toUpperCase()
    .slice(0, 6);
}

function buildColorImageMap(raw: unknown): Map<string, string | null> {
  const map = new Map<string, string | null>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (item && typeof item.color === 'string' && item.color.trim()) {
        map.set(item.color.trim().toLowerCase(), item.image_url ? String(item.image_url) : null);
      }
    }
  } else if (raw && typeof raw === 'object') {
    for (const [color, url] of Object.entries(raw as Record<string, unknown>)) {
      if (color.trim()) {
        map.set(color.trim().toLowerCase(), url ? String(url) : null);
      }
    }
  }
  return map;
}

export async function listProductsWithVariants(query: Record<string, string | undefined>) {
  const {
    category,
    listingType,
    material,
    search,
    size,
    bodyShape,
    undertone,
    includeInactive,
    lowStockOnly,
  } = query;

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (includeInactive !== 'true') {
    conditions.push('p.is_active = TRUE');
  }
  if (category && category !== 'ALL') {
    conditions.push('c.slug = ?');
    params.push(category);
  }
  if (material && material !== 'ALL') {
    conditions.push('p.material LIKE ?');
    params.push(`%${material.trim()}%`);
  }
  if (listingType && listingType !== 'ALL') {
    if (listingType === 'BUYABLE') {
      conditions.push(`p.listing_type IN ('SALE_ONLY', 'BOTH')`);
    } else if (listingType === 'RENTABLE') {
      conditions.push(`p.listing_type IN ('RENT_ONLY', 'BOTH')`);
    } else {
      conditions.push('p.listing_type = ?');
      params.push(listingType);
    }
  }
  if (search?.trim()) {
    const q = `%${search.trim()}%`;
    conditions.push(
      '(p.name LIKE ? OR p.sku_prefix LIKE ? OR p.material LIKE ? OR p.cultural_story LIKE ?)'
    );
    params.push(q, q, q, q);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const [productRows] = await pool.query<RowDataPacket[]>(
    `SELECT p.*, c.name AS category_name, c.slug AS category_slug
     FROM products p
     JOIN categories c ON c.id = p.category_id
     ${whereClause}
     ORDER BY p.id ASC`,
    params
  );

  if (productRows.length === 0) return [];

  const productIds = productRows.map((p) => p.id);
  const variantConditions = [`product_id IN (${productIds.map(() => '?').join(',')})`];
  const variantParams: unknown[] = [...productIds];

  if (size && size !== 'ALL') {
    variantConditions.push('size = ?');
    variantParams.push(size);
  }
  if (bodyShape && bodyShape !== 'ALL') {
    variantConditions.push('FIND_IN_SET(?, body_shape_tags) > 0');
    variantParams.push(bodyShape);
  }
  if (undertone && undertone !== 'ALL') {
    variantConditions.push('FIND_IN_SET(?, undertone_tags) > 0');
    variantParams.push(undertone);
  }
  if (lowStockOnly === 'true') {
    variantConditions.push('available_qty <= min_stock_alert');
  }

  const [variantRows] = await pool.query<RowDataPacket[]>(
    `SELECT *
     FROM product_variants
     WHERE ${variantConditions.join(' AND ')}
     ORDER BY product_id ASC, color ASC, FIELD(size, 'S', 'M', 'L', 'XL', 'Freesize'), id ASC`,
    variantParams
  );

  const variantsByProduct = new Map<number, RowDataPacket[]>();
  for (const v of variantRows) {
    const list = variantsByProduct.get(v.product_id) ?? [];
    list.push(v);
    variantsByProduct.set(v.product_id, list);
  }

  const hasVariantFilter = Boolean(
    (size && size !== 'ALL') ||
      (bodyShape && bodyShape !== 'ALL') ||
      (undertone && undertone !== 'ALL') ||
      lowStockOnly === 'true'
  );

  return productRows
    .map((p) => {
      const variants = variantsByProduct.get(p.id) ?? [];
      const totalAvailable = variants.reduce((s, v) => s + Number(v.available_qty), 0);
      const totalRented = variants.reduce((s, v) => s + Number(v.rented_qty), 0);
      const totalLaundry = variants.reduce((s, v) => s + Number(v.laundry_qty), 0);
      return {
        ...p,
        total_available: totalAvailable,
        total_rented: totalRented,
        total_laundry: totalLaundry,
        variants,
      };
    })
    .filter((p) => !hasVariantFilter || p.variants.length > 0);
}

router.get('/', async (req: Request, res: Response) => {
  try {
    const products = await listProductsWithVariants(
      req.query as Record<string, string | undefined>
    );
    res.json({ products });
  } catch (err) {
    console.error('[PRODUCTS/LIST]', err);
    res.status(500).json({ error: 'Không thể tải danh sách sản phẩm.' });
  }
});

router.get('/qr/:qr_token', async (req: Request, res: Response) => {
  try {
    const qrToken = decodeURIComponent(String(req.params.qr_token ?? '')).trim();
    if (!qrToken) {
      res.status(400).json({ error: 'Thiếu mã QR sản phẩm.' });
      return;
    }

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT pv.id, pv.product_id, pv.sku, pv.color, pv.size,
              pv.available_qty, pv.rented_qty, pv.laundry_qty, pv.min_stock_alert,
              pv.body_shape_tags, pv.undertone_tags, pv.qr_token,
              pv.image_url AS variant_image_url,
              p.category_id, p.sku_prefix, p.name AS product_name, p.listing_type,
              p.base_price, p.rental_price_per_day, p.deposit_amount,
              p.material, p.cultural_story, p.image_url AS product_image_url, p.is_active,
              c.name AS category_name, c.slug AS category_slug
       FROM product_variants pv
       JOIN products p ON p.id = pv.product_id
       JOIN categories c ON c.id = p.category_id
       WHERE pv.qr_token = ? OR pv.sku = ?
       LIMIT 1`,
      [qrToken, qrToken.toUpperCase()]
    );

    if (rows.length === 0) {
      res.status(404).json({ error: `Không tìm thấy sản phẩm với mã QR "${qrToken}".` });
      return;
    }

    const item = rows[0];
    const isAccessoryAlready = item.category_slug === 'phu-kien-thu-cong';
    const targetSlugs = isAccessoryAlready
      ? `('co-phuc-ao-dai', 'ao-ung-dung')`
      : `('phu-kien-thu-cong', 'quan-vay-moc')`;

    const [accessoryRows] = await pool.query<RowDataPacket[]>(
      `SELECT p.id AS product_id, p.name AS product_name, p.listing_type,
              p.base_price, p.rental_price_per_day, p.deposit_amount,
              p.material, p.cultural_story, COALESCE(pv.image_url, p.image_url) AS image_url,
              c.name AS category_name,
              pv.id AS variant_id, pv.sku, pv.color, pv.size, pv.available_qty, pv.qr_token
       FROM products p
       JOIN categories c ON c.id = p.category_id
       JOIN product_variants pv ON pv.product_id = p.id
       WHERE p.is_active = TRUE
         AND c.slug IN ${targetSlugs}
         AND p.id != ?
         AND pv.available_qty > 0
       ORDER BY (c.slug = 'phu-kien-thu-cong') DESC, pv.available_qty DESC
       LIMIT 6`,
      [item.product_id]
    );

    // Deduplicate suggested accessories by product_id
    const seen = new Set<number>();
    const suggestedAccessories = [];
    for (const acc of accessoryRows) {
      if (!seen.has(acc.product_id)) {
        seen.add(acc.product_id);
        suggestedAccessories.push(acc);
      }
      if (suggestedAccessories.length >= 4) break;
    }

    res.json({
      variant: {
        id: item.id,
        sku: item.sku,
        color: item.color,
        size: item.size,
        available_qty: item.available_qty,
        rented_qty: item.rented_qty,
        laundry_qty: item.laundry_qty,
        qr_token: item.qr_token,
        image_url: item.variant_image_url || item.product_image_url || null,
        body_shape_tags: item.body_shape_tags,
        undertone_tags: item.undertone_tags,
      },
      product: {
        id: item.product_id,
        sku_prefix: item.sku_prefix,
        name: item.product_name,
        category_name: item.category_name,
        category_slug: item.category_slug,
        listing_type: item.listing_type,
        base_price: item.base_price,
        rental_price_per_day: item.rental_price_per_day,
        deposit_amount: item.deposit_amount,
        material: item.material,
        cultural_story: item.cultural_story,
        image_url: item.variant_image_url || item.product_image_url,
      },
      suggested_accessories: suggestedAccessories,
    });
  } catch (err) {
    console.error('[PRODUCTS/QR]', err);
    res.status(500).json({ error: 'Không thể tra cứu mã QR sản phẩm.' });
  }
});

router.get('/:id', async (req: Request, res: Response) => {
  try {
    const productId = Number(req.params.id);
    if (!Number.isFinite(productId)) {
      res.status(400).json({ error: 'Mã sản phẩm không hợp lệ.' });
      return;
    }

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?
       LIMIT 1`,
      [productId]
    );

    if (rows.length === 0) {
      res.status(404).json({ error: 'Không tìm thấy sản phẩm.' });
      return;
    }

    const [variants] = await pool.query<RowDataPacket[]>(
      `SELECT *
       FROM product_variants
       WHERE product_id = ?
       ORDER BY color ASC, FIELD(size, 'S', 'M', 'L', 'XL', 'Freesize'), id ASC`,
      [productId]
    );

    const totalAvailable = variants.reduce((s, v) => s + Number(v.available_qty), 0);
    const totalRented = variants.reduce((s, v) => s + Number(v.rented_qty), 0);
    const totalLaundry = variants.reduce((s, v) => s + Number(v.laundry_qty), 0);

    res.json({
      product: {
        ...rows[0],
        total_available: totalAvailable,
        total_rented: totalRented,
        total_laundry: totalLaundry,
        variants,
      },
    });
  } catch (err) {
    console.error('[PRODUCTS/DETAIL]', err);
    res.status(500).json({ error: 'Không thể tải chi tiết sản phẩm.' });
  }
});

router.post(
  '/',
  requireRole(['ADMIN', 'SHOP_MANAGER', 'INVENTORY_MANAGER']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const {
        category_id,
        sku_prefix,
        name,
        listing_type,
        base_price,
        rental_price_per_day,
        deposit_amount,
        material,
        cultural_story,
        image_url,
        color_images,
        variants,
      } = req.body;

      if (!category_id || !sku_prefix?.trim() || !name?.trim() || !listing_type) {
        res.status(400).json({ error: 'Thiếu thông tin sản phẩm bắt buộc.' });
        return;
      }

      const colorImageMap = buildColorImageMap(color_images);

      const createdId = await withTransaction(async (conn) => {
        const prefix = sku_prefix.trim().toUpperCase();
        const defaultProductImg =
          image_url?.trim() ||
          Array.from(colorImageMap.values()).find(Boolean) ||
          '/images/products/ao-dai-ngu-than.svg';

        const [result] = await conn.query<ResultSetHeader>(
          `INSERT INTO products
            (category_id, sku_prefix, name, listing_type, base_price, rental_price_per_day, deposit_amount, material, cultural_story, image_url, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE)`,
          [
            Number(category_id),
            prefix,
            name.trim(),
            listing_type,
            Number(base_price || 0),
            Number(rental_price_per_day || 0),
            Number(deposit_amount || 0),
            material || null,
            cultural_story || null,
            defaultProductImg,
          ]
        );
        const productId = result.insertId;

        if (Array.isArray(variants) && variants.length > 0) {
          for (const v of variants) {
            const colorName = String(v.color || 'Mộc').trim();
            const sizeName = String(v.size || 'M').trim();
            const colorSlug = toSkuSlug(colorName);
            const fallbackSku = colorSlug
              ? `${prefix}-${colorSlug}-${sizeName}`
              : `${prefix}-${sizeName}`;
            const sku = (v.sku ? String(v.sku) : fallbackSku).trim().toUpperCase();
            const qrToken = (v.qr_token ? String(v.qr_token) : `QR-${sku}`).trim();
            const qty = Math.max(0, Number(v.available_qty || 0));
            const variantImg =
              v.image_url !== undefined
                ? v.image_url || null
                : colorImageMap.get(colorName.toLowerCase()) ?? null;

            const [vIns] = await conn.query<ResultSetHeader>(
              `INSERT INTO product_variants
                (product_id, sku, color, size, image_url, available_qty, rented_qty, laundry_qty, min_stock_alert, body_shape_tags, undertone_tags, qr_token)
               VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?)`,
              [
                productId,
                sku,
                colorName,
                sizeName,
                variantImg,
                qty,
                Number(v.min_stock_alert ?? 3),
                v.body_shape_tags || 'HOURGLASS,RECTANGLE,PEAR',
                v.undertone_tags || 'WARM,COOL,NEUTRAL',
                qrToken,
              ]
            );
            if (qty > 0) {
              await recordInventoryTransaction(conn, {
                variantId: vIns.insertId,
                transactionType: 'STOCK_IN',
                quantity: qty,
                performedBy: req.user!.userId,
                note: `Khởi tạo tồn kho ${sku}`,
              });
            }
          }
        }

        await writeAuditLog(
          req.user!.userId,
          'CREATE_PRODUCT',
          'products',
          productId,
          null,
          {
            sku_prefix: prefix,
            name: name.trim(),
            listing_type,
            base_price: Number(base_price || 0),
            rental_price_per_day: Number(rental_price_per_day || 0),
            variant_count: Array.isArray(variants) ? variants.length : 0,
          },
          { conn, ipAddress: req.ip }
        );

        return productId;
      });

      res.status(201).json({ id: createdId, message: 'Đã thêm sản phẩm mới thành công.' });
    } catch (err) {
      console.error('[PRODUCTS/CREATE]', err);
      res.status(500).json({ error: 'Không thể tạo sản phẩm (kiểm tra trùng SKU).' });
    }
  }
);

async function updateProductHandler(req: AuthenticatedRequest, res: Response) {
  try {
    const productId = Number(req.params.id);
    if (!Number.isFinite(productId)) {
      res.status(400).json({ error: 'Mã sản phẩm không hợp lệ.' });
      return;
    }

    const {
      category_id,
      name,
      listing_type,
      base_price,
      rental_price_per_day,
      deposit_amount,
      material,
      cultural_story,
      image_url,
      is_active,
      color_images,
      variants,
      sync_variants,
    } = req.body;

    const colorImageMap = buildColorImageMap(color_images);

    await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>(
        `SELECT * FROM products WHERE id = ? FOR UPDATE`,
        [productId]
      );
      if (rows.length === 0) {
        throw new HttpError(404, 'Không tìm thấy sản phẩm.');
      }

      const prev = rows[0];
      const nextBase = base_price !== undefined ? Number(base_price) : Number(prev.base_price);
      const nextRental =
        rental_price_per_day !== undefined
          ? Number(rental_price_per_day)
          : Number(prev.rental_price_per_day);
      const nextDeposit =
        deposit_amount !== undefined ? Number(deposit_amount) : Number(prev.deposit_amount);

      const resolvedProductImage =
        image_url !== undefined ? image_url || prev.image_url : null;

      await conn.query(
        `UPDATE products
         SET category_id = COALESCE(?, category_id),
             name = COALESCE(?, name),
             listing_type = COALESCE(?, listing_type),
             base_price = ?,
             rental_price_per_day = ?,
             deposit_amount = ?,
             material = COALESCE(?, material),
             cultural_story = COALESCE(?, cultural_story),
             image_url = COALESCE(?, image_url),
             is_active = COALESCE(?, is_active)
         WHERE id = ?`,
        [
          category_id !== undefined ? Number(category_id) : null,
          name?.trim() || null,
          listing_type ?? null,
          nextBase,
          nextRental,
          nextDeposit,
          material ?? null,
          cultural_story ?? null,
          resolvedProductImage,
          typeof is_active === 'boolean' ? is_active : null,
          productId,
        ]
      );

      if (colorImageMap.size > 0) {
        const [existingColorRows] = await conn.query<RowDataPacket[]>(
          `SELECT id, color FROM product_variants WHERE product_id = ?`,
          [productId]
        );
        for (const ev of existingColorRows) {
          const key = String(ev.color || '').trim().toLowerCase();
          if (colorImageMap.has(key)) {
            await conn.query(`UPDATE product_variants SET image_url = ? WHERE id = ?`, [
              colorImageMap.get(key) ?? null,
              ev.id,
            ]);
          }
        }
      }

      if (Array.isArray(variants)) {
        const [existingVariants] = await conn.query<RowDataPacket[]>(
          `SELECT * FROM product_variants WHERE product_id = ? FOR UPDATE`,
          [productId]
        );

        const matchedIds = new Set<number>();

        for (const v of variants) {
          const colorName = String(v.color || 'Mộc').trim();
          const sizeName = String(v.size || 'M').trim();
          const colorKey = colorName.toLowerCase();
          const resolvedVariantImg =
            v.image_url !== undefined
              ? v.image_url || null
              : colorImageMap.has(colorKey)
              ? colorImageMap.get(colorKey) ?? null
              : undefined;

          const existing = existingVariants.find(
            (ev) =>
              (v.id && Number(ev.id) === Number(v.id)) ||
              (String(ev.color || '').trim().toLowerCase() === colorKey &&
                String(ev.size || '') === sizeName)
          );

          if (existing) {
            matchedIds.add(existing.id);
            const nextQty =
              v.available_qty !== undefined
                ? Math.max(0, Math.floor(Number(v.available_qty)))
                : Number(existing.available_qty);
            const diff = nextQty - Number(existing.available_qty);
            const nextMinAlert =
              v.min_stock_alert !== undefined
                ? Math.max(0, Math.floor(Number(v.min_stock_alert)))
                : Number(existing.min_stock_alert);

            await conn.query(
              `UPDATE product_variants
               SET color = ?,
                   size = ?,
                   image_url = ?,
                   available_qty = ?,
                   min_stock_alert = ?,
                   body_shape_tags = COALESCE(?, body_shape_tags),
                   undertone_tags = COALESCE(?, undertone_tags)
               WHERE id = ?`,
              [
                colorName,
                sizeName,
                resolvedVariantImg !== undefined ? resolvedVariantImg : existing.image_url ?? null,
                nextQty,
                nextMinAlert,
                v.body_shape_tags ?? null,
                v.undertone_tags ?? null,
                existing.id,
              ]
            );

            if (diff !== 0) {
              await recordInventoryTransaction(conn, {
                variantId: existing.id,
                transactionType: diff > 0 ? 'STOCK_IN' : 'ADJUSTMENT',
                quantity: diff,
                performedBy: req.user!.userId,
                note: `Cập nhật biến thể ${existing.sku} (${existing.available_qty} -> ${nextQty})`,
              });
            }
          } else {
            const colorSlug = toSkuSlug(colorName);
            const baseSku = v.sku
              ? String(v.sku).trim().toUpperCase()
              : `${prev.sku_prefix}-${colorSlug ? `${colorSlug}-` : ''}${sizeName}`;
            let uniqueSku = baseSku;
            let suffix = 1;
            const [skuCheck] = await conn.query<RowDataPacket[]>(
              `SELECT sku FROM product_variants WHERE sku LIKE ?`,
              [`${baseSku}%`]
            );
            const takenSkus = new Set(skuCheck.map((r) => String(r.sku).toUpperCase()));
            while (takenSkus.has(uniqueSku.toUpperCase())) {
              uniqueSku = `${baseSku}-${suffix++}`;
            }

            const qrToken = (v.qr_token ? String(v.qr_token) : `QR-${uniqueSku}`).trim();
            const qty = Math.max(0, Math.floor(Number(v.available_qty ?? 0)));

            const [vIns] = await conn.query<ResultSetHeader>(
              `INSERT INTO product_variants
                (product_id, sku, color, size, image_url, available_qty, rented_qty, laundry_qty, min_stock_alert, body_shape_tags, undertone_tags, qr_token)
               VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?)`,
              [
                productId,
                uniqueSku,
                colorName,
                sizeName,
                resolvedVariantImg !== undefined ? resolvedVariantImg : null,
                qty,
                Number(v.min_stock_alert ?? 3),
                v.body_shape_tags || 'HOURGLASS,RECTANGLE,PEAR',
                v.undertone_tags || 'WARM,COOL,NEUTRAL',
                qrToken,
              ]
            );
            matchedIds.add(vIns.insertId);
            if (qty > 0) {
              await recordInventoryTransaction(conn, {
                variantId: vIns.insertId,
                transactionType: 'STOCK_IN',
                quantity: qty,
                performedBy: req.user!.userId,
                note: `Thêm biến thể ${uniqueSku}`,
              });
            }
          }
        }

        if (sync_variants === true) {
          for (const ev of existingVariants) {
            if (matchedIds.has(ev.id)) continue;
            if (Number(ev.rented_qty) > 0 || Number(ev.laundry_qty) > 0) continue;

            const [[refOrder]] = await conn.query<RowDataPacket[]>(
              `SELECT COUNT(*) AS cnt FROM order_items WHERE variant_id = ?`,
              [ev.id]
            );
            const [[refRental]] = await conn.query<RowDataPacket[]>(
              `SELECT COUNT(*) AS cnt FROM rental_items WHERE variant_id = ?`,
              [ev.id]
            );
            const [[refTx]] = await conn.query<RowDataPacket[]>(
              `SELECT COUNT(*) AS cnt FROM inventory_transactions WHERE variant_id = ?`,
              [ev.id]
            );

            if (
              Number(refOrder.cnt) === 0 &&
              Number(refRental.cnt) === 0 &&
              Number(refTx.cnt) === 0
            ) {
              await conn.query(`DELETE FROM product_variants WHERE id = ?`, [ev.id]);
            } else if (Number(ev.available_qty) > 0) {
              await conn.query(`UPDATE product_variants SET available_qty = 0 WHERE id = ?`, [ev.id]);
            }
          }
        }
      }

      const priceChanged =
        nextBase !== Number(prev.base_price) ||
        nextRental !== Number(prev.rental_price_per_day) ||
        nextDeposit !== Number(prev.deposit_amount);

      await writeAuditLog(
        req.user!.userId,
        priceChanged ? 'UPDATE_PRODUCT_PRICE' : 'UPDATE_PRODUCT',
        'products',
        productId,
        {
          name: prev.name,
          base_price: Number(prev.base_price),
          rental_price_per_day: Number(prev.rental_price_per_day),
          deposit_amount: Number(prev.deposit_amount),
          is_active: Boolean(prev.is_active),
        },
        {
          name: name?.trim() || prev.name,
          base_price: nextBase,
          rental_price_per_day: nextRental,
          deposit_amount: nextDeposit,
          is_active: typeof is_active === 'boolean' ? is_active : Boolean(prev.is_active),
          updated_images: Boolean(image_url || colorImageMap.size > 0),
          variants_synced: Array.isArray(variants),
        },
        { conn, ipAddress: req.ip }
      );
    });

    res.json({ message: 'Đã cập nhật sản phẩm, ảnh theo màu & biến thể.' });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    console.error('[PRODUCTS/UPDATE]', err);
    res.status(500).json({ error: 'Không thể cập nhật sản phẩm.' });
  }
}

router.put('/:id', requireRole(['ADMIN', 'SHOP_MANAGER', 'INVENTORY_MANAGER']), updateProductHandler);
router.patch('/:id', requireRole(['ADMIN', 'SHOP_MANAGER', 'INVENTORY_MANAGER']), updateProductHandler);

export default router;
