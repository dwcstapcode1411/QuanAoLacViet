import { Router, Request, Response } from 'express';
import { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { pool, withTransaction } from '../config/db';
import { AuthenticatedRequest, requireRole } from '../middleware/auth';
import { HttpError } from '../utils/pricing';
import { recordInventoryTransaction, writeAuditLog } from '../utils/settings';

const router = Router();

router.get('/categories', async (_req: Request, res: Response) => {
  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT c.id, c.name, c.slug, c.description,
              COUNT(CASE WHEN p.is_active = TRUE THEN p.id END) AS product_count
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id
       GROUP BY c.id
       ORDER BY c.id ASC`
    );
    res.json({ categories: rows });
  } catch (err) {
    console.error('[CATALOG/CATEGORIES]', err);
    res.status(500).json({ error: 'Không thể tải danh mục sản phẩm.' });
  }
});

router.get('/products', async (req: Request, res: Response) => {
  try {
    const {
      category,
      listingType,
      search,
      size,
      bodyShape,
      undertone,
      includeInactive,
      lowStockOnly,
    } = req.query as Record<string, string | undefined>;

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (includeInactive !== 'true') {
      conditions.push('p.is_active = TRUE');
    }
    if (category && category !== 'ALL') {
      conditions.push('c.slug = ?');
      params.push(category);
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

    if (productRows.length === 0) {
      res.json({ products: [] });
      return;
    }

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
       ORDER BY product_id ASC, FIELD(size, 'S', 'M', 'L', 'XL'), id ASC`,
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

    const products = productRows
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

    res.json({ products });
  } catch (err) {
    console.error('[CATALOG/PRODUCTS]', err);
    res.status(500).json({ error: 'Không thể tải danh sách sản phẩm.' });
  }
});

router.post(
  '/products',
  requireRole('ADMIN', 'SHOP_MANAGER', 'INVENTORY_MANAGER'),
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
        variants,
      } = req.body;

      if (!category_id || !sku_prefix?.trim() || !name?.trim() || !listing_type) {
        res.status(400).json({ error: 'Thiếu thông tin sản phẩm bắt buộc.' });
        return;
      }

      const createdId = await withTransaction(async (conn) => {
        const [result] = await conn.query<ResultSetHeader>(
          `INSERT INTO products
            (category_id, sku_prefix, name, listing_type, base_price, rental_price_per_day, deposit_amount, material, cultural_story, image_url, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE)`,
          [
            Number(category_id),
            sku_prefix.trim().toUpperCase(),
            name.trim(),
            listing_type,
            Number(base_price || 0),
            Number(rental_price_per_day || 0),
            Number(deposit_amount || 0),
            material || null,
            cultural_story || null,
            image_url || '/images/products/ao-dai-ngu-than.svg',
          ]
        );
        const productId = result.insertId;

        if (Array.isArray(variants) && variants.length > 0) {
          for (const v of variants) {
            const sku = (v.sku || `${sku_prefix.trim().toUpperCase()}-${v.size || 'M'}`).toUpperCase();
            const qrToken = v.qr_token || `QR-${sku}`;
            const qty = Math.max(0, Number(v.available_qty || 0));
            const [vIns] = await conn.query<ResultSetHeader>(
              `INSERT INTO product_variants
                (product_id, sku, color, size, available_qty, rented_qty, laundry_qty, min_stock_alert, body_shape_tags, undertone_tags, qr_token)
               VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?)`,
              [
                productId,
                sku,
                v.color || 'Mộc',
                v.size || 'M',
                qty,
                Number(v.min_stock_alert || 3),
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
                note: `Khởi tạo tồn kho sản phẩm ${sku}`,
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
          { sku_prefix, name, listing_type },
          { conn, ipAddress: req.ip }
        );

        return productId;
      });

      res.status(201).json({ id: createdId, message: 'Đã thêm sản phẩm mới vào danh mục.' });
    } catch (err) {
      console.error('[CATALOG/CREATE_PRODUCT]', err);
      res.status(500).json({ error: 'Không thể tạo sản phẩm (kiểm tra trùng SKU).' });
    }
  }
);

router.post(
  '/variants/:id/inventory',
  requireRole('ADMIN', 'SHOP_MANAGER', 'INVENTORY_MANAGER', 'WAREHOUSE_STAFF'),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const variantId = Number(req.params.id);
      const { transaction_type, quantity, min_stock_alert, note } = req.body as {
        transaction_type?: 'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT';
        quantity?: number;
        min_stock_alert?: number;
        note?: string;
      };

      const qty = Math.floor(Number(quantity || 0));
      const txType = transaction_type || 'STOCK_IN';

      const updated = await withTransaction(async (conn) => {
        const [rows] = await conn.query<RowDataPacket[]>(
          `SELECT id, sku, available_qty, min_stock_alert FROM product_variants WHERE id = ? FOR UPDATE`,
          [variantId]
        );
        if (rows.length === 0) {
          throw new HttpError(404, 'Không tìm thấy biến thể sản phẩm.');
        }
        const current = rows[0];
        let nextAvailable = Number(current.available_qty);

        if (txType === 'STOCK_IN') {
          if (qty <= 0) throw new HttpError(400, 'Số lượng nhập kho phải > 0.');
          nextAvailable += qty;
        } else if (txType === 'STOCK_OUT') {
          if (qty <= 0) throw new HttpError(400, 'Số lượng xuất kho phải > 0.');
          if (nextAvailable < qty) {
            throw new HttpError(400, `Kho chỉ còn ${nextAvailable} sản phẩm để xuất.`);
          }
          nextAvailable -= qty;
        } else {
          // ADJUSTMENT sets exact available_qty or delta
          nextAvailable = Math.max(0, qty);
        }

        await conn.query(
          `UPDATE product_variants
           SET available_qty = ?,
               min_stock_alert = COALESCE(?, min_stock_alert)
           WHERE id = ?`,
          [
            nextAvailable,
            min_stock_alert !== undefined ? Math.max(0, Number(min_stock_alert)) : null,
            variantId,
          ]
        );

        await recordInventoryTransaction(conn, {
          variantId,
          transactionType: txType,
          quantity: qty,
          performedBy: req.user!.userId,
          note: note?.trim() || `${txType} (${current.sku})`,
        });

        await writeAuditLog(
          req.user!.userId,
          `INVENTORY_${txType}`,
          'product_variants',
          variantId,
          { available_qty: current.available_qty },
          { available_qty: nextAvailable },
          { conn, ipAddress: req.ip }
        );

        return { sku: current.sku, available_qty: nextAvailable };
      });

      res.json({
        message: `Đã cập nhật tồn kho ${updated.sku} (Sẵn kho: ${updated.available_qty}).`,
        ...updated,
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[CATALOG/INVENTORY]', err);
      res.status(500).json({ error: 'Không thể cập nhật sổ cái kho.' });
    }
  }
);

router.patch(
  '/variants/:id/laundry-complete',
  requireRole('ADMIN', 'SHOP_MANAGER', 'INVENTORY_MANAGER', 'WAREHOUSE_STAFF'),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const variantId = Number(req.params.id);
      const requestedQty = req.body?.quantity ? Number(req.body.quantity) : undefined;

      const updated = await withTransaction(async (conn) => {
        const [rows] = await conn.query<RowDataPacket[]>(
          `SELECT id, sku, available_qty, laundry_qty FROM product_variants WHERE id = ? FOR UPDATE`,
          [variantId]
        );
        if (rows.length === 0) {
          throw new HttpError(404, 'Không tìm thấy biến thể.');
        }

        const currentLaundry = Number(rows[0].laundry_qty || 0);
        if (currentLaundry <= 0) {
          throw new HttpError(400, 'Biến thể này hiện không có đồ chờ giặt hấp.');
        }

        const moveQty = requestedQty
          ? Math.min(currentLaundry, Math.max(1, requestedQty))
          : currentLaundry;

        await conn.query(
          `UPDATE product_variants
           SET laundry_qty = laundry_qty - ?,
               available_qty = available_qty + ?
           WHERE id = ?`,
          [moveQty, moveQty, variantId]
        );

        await recordInventoryTransaction(conn, {
          variantId,
          transactionType: 'LAUNDRY_DONE',
          quantity: moveQty,
          performedBy: req.user!.userId,
          note: `Hoàn tất giặt hấp & kiểm duyệt ${moveQty} bộ (${rows[0].sku})`,
        });

        return { sku: rows[0].sku, moved: moveQty };
      });

      res.json({
        message: `Đã hoàn tất giặt hấp ${updated.moved} sản phẩm (${updated.sku}) về kho sẵn sàng.`,
        ...updated,
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[CATALOG/LAUNDRY_COMPLETE]', err);
      res.status(500).json({ error: 'Không thể xử lý kho giặt ủi.' });
    }
  }
);

router.get(
  '/inventory-transactions',
  requireRole('ADMIN', 'SHOP_MANAGER', 'INVENTORY_MANAGER', 'WAREHOUSE_STAFF'),
  async (_req: Request, res: Response) => {
    try {
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT it.*, pv.sku, pv.color, pv.size, p.name AS product_name,
                u.full_name AS performed_by_name
         FROM inventory_transactions it
         JOIN product_variants pv ON pv.id = it.variant_id
         JOIN products p ON p.id = pv.product_id
         LEFT JOIN users u ON u.id = it.performed_by
         ORDER BY it.created_at DESC, it.id DESC
         LIMIT 80`
      );
      res.json({ transactions: rows });
    } catch (err) {
      console.error('[CATALOG/INV_TX]', err);
      res.status(500).json({ error: 'Không thể tải lịch sử xuất nhập kho.' });
    }
  }
);

export default router;
