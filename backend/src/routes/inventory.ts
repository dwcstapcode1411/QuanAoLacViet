import { Router, Response } from 'express';
import { RowDataPacket } from 'mysql2/promise';
import { pool, withTransaction } from '../config/db';
import { AuthenticatedRequest, requireRole } from '../middleware/auth';
import { HttpError } from '../utils/pricing';
import { recordInventoryTransaction, writeAuditLog } from '../utils/settings';

const router = Router();

router.post(
  '/stock-in',
  requireRole(['ADMIN', 'INVENTORY_MANAGER', 'WAREHOUSE_STAFF', 'SHOP_MANAGER']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { variant_id, sku, quantity, note } = req.body as {
        variant_id?: number;
        sku?: string;
        quantity?: number;
        note?: string;
      };

      const qty = Math.floor(Number(quantity || 0));
      if (qty <= 0) {
        res.status(400).json({ error: 'Số lượng nhập kho phải lớn hơn 0.' });
        return;
      }
      if (!variant_id && !sku?.trim()) {
        res.status(400).json({ error: 'Vui lòng cung cấp variant_id hoặc sku.' });
        return;
      }

      const result = await withTransaction(async (conn) => {
        const [rows] = await conn.query<RowDataPacket[]>(
          variant_id
            ? `SELECT id, sku, available_qty FROM product_variants WHERE id = ? FOR UPDATE`
            : `SELECT id, sku, available_qty FROM product_variants WHERE sku = ? FOR UPDATE`,
          [variant_id ? Number(variant_id) : sku!.trim().toUpperCase()]
        );
        if (rows.length === 0) {
          throw new HttpError(404, 'Không tìm thấy biến thể sản phẩm.');
        }

        const current = rows[0];
        const nextQty = Number(current.available_qty) + qty;

        await conn.query(
          `UPDATE product_variants SET available_qty = ? WHERE id = ?`,
          [nextQty, current.id]
        );

        await recordInventoryTransaction(conn, {
          variantId: current.id,
          transactionType: 'STOCK_IN',
          quantity: qty,
          performedBy: req.user!.userId,
          note: note?.trim() || `Nhập kho ${qty} sản phẩm (${current.sku})`,
        });

        await writeAuditLog(
          req.user!.userId,
          'INVENTORY_STOCK_IN',
          'product_variants',
          current.id,
          { available_qty: Number(current.available_qty) },
          { available_qty: nextQty, added: qty, note: note?.trim() || null },
          { conn, ipAddress: req.ip }
        );

        return { variant_id: current.id, sku: current.sku, available_qty: nextQty };
      });

      res.json({
        message: `Đã nhập kho +${qty} sản phẩm ${result.sku} (Tồn mới: ${result.available_qty}).`,
        ...result,
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[INVENTORY/STOCK_IN]', err);
      res.status(500).json({ error: 'Không thể nhập kho.' });
    }
  }
);

router.post(
  '/adjust',
  requireRole(['ADMIN', 'SHOP_MANAGER', 'INVENTORY_MANAGER']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { variant_id, sku, new_qty, quantity, reason } = req.body as {
        variant_id?: number;
        sku?: string;
        new_qty?: number;
        quantity?: number;
        reason?: string;
      };

      const cleanReason = reason?.trim();
      if (!cleanReason) {
        res.status(400).json({ error: 'Bắt buộc phải nhập lý do (reason) khi điều chỉnh kiểm kê kho.' });
        return;
      }

      const targetQtyInput = new_qty !== undefined ? new_qty : quantity;
      if (targetQtyInput === undefined || !Number.isFinite(Number(targetQtyInput))) {
        res.status(400).json({ error: 'Vui lòng cung cấp số lượng tồn thực tế (new_qty).' });
        return;
      }
      const targetQty = Math.max(0, Math.floor(Number(targetQtyInput)));

      if (!variant_id && !sku?.trim()) {
        res.status(400).json({ error: 'Vui lòng cung cấp variant_id hoặc sku.' });
        return;
      }

      const result = await withTransaction(async (conn) => {
        const [rows] = await conn.query<RowDataPacket[]>(
          variant_id
            ? `SELECT id, sku, available_qty FROM product_variants WHERE id = ? FOR UPDATE`
            : `SELECT id, sku, available_qty FROM product_variants WHERE sku = ? FOR UPDATE`,
          [variant_id ? Number(variant_id) : sku!.trim().toUpperCase()]
        );
        if (rows.length === 0) {
          throw new HttpError(404, 'Không tìm thấy biến thể sản phẩm.');
        }

        const current = rows[0];
        const oldQty = Number(current.available_qty);
        const diff = targetQty - oldQty;

        await conn.query(
          `UPDATE product_variants SET available_qty = ? WHERE id = ?`,
          [targetQty, current.id]
        );

        await recordInventoryTransaction(conn, {
          variantId: current.id,
          transactionType: 'ADJUSTMENT',
          quantity: diff,
          performedBy: req.user!.userId,
          note: `Kiểm kê điều chỉnh (${oldQty} -> ${targetQty}): ${cleanReason}`,
        });

        await writeAuditLog(
          req.user!.userId,
          'INVENTORY_ADJUST',
          'product_variants',
          current.id,
          { available_qty: oldQty },
          { available_qty: targetQty, delta: diff, reason: cleanReason },
          { conn, ipAddress: req.ip }
        );

        return {
          variant_id: current.id,
          sku: current.sku,
          old_qty: oldQty,
          available_qty: targetQty,
          reason: cleanReason,
        };
      });

      res.json({
        message: `Đã điều chỉnh kiểm kê ${result.sku} từ ${result.old_qty} thành ${result.available_qty}.`,
        ...result,
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[INVENTORY/ADJUST]', err);
      res.status(500).json({ error: 'Không thể điều chỉnh tồn kho.' });
    }
  }
);

router.patch(
  '/finish-laundry',
  requireRole(['ADMIN', 'WAREHOUSE_STAFF', 'INVENTORY_MANAGER', 'SHOP_MANAGER']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { variant_id, sku, quantity } = req.body as {
        variant_id?: number;
        sku?: string;
        quantity?: number;
      };

      if (!variant_id && !sku?.trim()) {
        res.status(400).json({ error: 'Vui lòng cung cấp variant_id hoặc sku.' });
        return;
      }

      const result = await withTransaction(async (conn) => {
        const [rows] = await conn.query<RowDataPacket[]>(
          variant_id
            ? `SELECT id, sku, available_qty, laundry_qty FROM product_variants WHERE id = ? FOR UPDATE`
            : `SELECT id, sku, available_qty, laundry_qty FROM product_variants WHERE sku = ? FOR UPDATE`,
          [variant_id ? Number(variant_id) : sku!.trim().toUpperCase()]
        );
        if (rows.length === 0) {
          throw new HttpError(404, 'Không tìm thấy biến thể sản phẩm.');
        }

        const current = rows[0];
        const currentLaundry = Number(current.laundry_qty || 0);
        if (currentLaundry <= 0) {
          throw new HttpError(400, `Mẫu ${current.sku} hiện không có đồ đang chờ giặt hấp.`);
        }

        const moveQty =
          quantity !== undefined
            ? Math.min(currentLaundry, Math.max(1, Math.floor(Number(quantity))))
            : currentLaundry;

        await conn.query(
          `UPDATE product_variants
           SET laundry_qty = laundry_qty - ?,
               available_qty = available_qty + ?
           WHERE id = ?`,
          [moveQty, moveQty, current.id]
        );

        await recordInventoryTransaction(conn, {
          variantId: current.id,
          transactionType: 'LAUNDRY_DONE',
          quantity: moveQty,
          performedBy: req.user!.userId,
          note: `Giặt hấp xong ${moveQty} bộ (${current.sku}) đưa về kho sẵn sàng`,
        });

        await writeAuditLog(
          req.user!.userId,
          'FINISH_LAUNDRY',
          'product_variants',
          current.id,
          { laundry_qty: currentLaundry, available_qty: Number(current.available_qty) },
          {
            laundry_qty: currentLaundry - moveQty,
            available_qty: Number(current.available_qty) + moveQty,
            moved: moveQty,
          },
          { conn, ipAddress: req.ip }
        );

        return {
          variant_id: current.id,
          sku: current.sku,
          moved: moveQty,
          available_qty: Number(current.available_qty) + moveQty,
          laundry_qty: currentLaundry - moveQty,
        };
      });

      res.json({
        message: `Đã hoàn tất giặt hấp ${result.moved} sản phẩm (${result.sku}) về kho sẵn sàng.`,
        ...result,
      });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('[INVENTORY/FINISH_LAUNDRY]', err);
      res.status(500).json({ error: 'Không thể xác nhận hoàn tất giặt hấp.' });
    }
  }
);

router.patch(
  '/variant-color-image',
  requireRole(['ADMIN', 'SHOP_MANAGER', 'INVENTORY_MANAGER']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { product_id, color, image_url } = req.body as {
        product_id?: number;
        color?: string;
        image_url?: string | null;
      };

      if (!product_id || !color?.trim()) {
        res.status(400).json({ error: 'Vui lòng cung cấp product_id và color.' });
        return;
      }

      const [result] = await pool.query(
        `UPDATE product_variants
         SET image_url = ?
         WHERE product_id = ? AND LOWER(TRIM(color)) = LOWER(TRIM(?))`,
        [image_url || null, Number(product_id), color.trim()]
      );

      const affected = (result as { affectedRows?: number }).affectedRows ?? 0;
      if (affected === 0) {
        res.status(404).json({ error: 'Không tìm thấy biến thể thuộc màu sắc đã chọn.' });
        return;
      }

      await writeAuditLog(
        req.user!.userId,
        'UPDATE_VARIANT_COLOR_IMAGE',
        'product_variants',
        Number(product_id),
        null,
        { color: color.trim(), updated_variants: affected, has_image: Boolean(image_url) },
        { ipAddress: req.ip }
      );

      res.json({
        message: `Đã cập nhật ảnh cho màu "${color.trim()}" (${affected} size).`,
        updated_variants: affected,
      });
    } catch (err) {
      console.error('[INVENTORY/VARIANT_COLOR_IMAGE]', err);
      res.status(500).json({ error: 'Không thể cập nhật ảnh theo màu.' });
    }
  }
);

router.get(
  '/transactions',
  requireRole(['ADMIN', 'SHOP_MANAGER', 'INVENTORY_MANAGER', 'WAREHOUSE_STAFF']),
  async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT it.*, pv.sku, pv.color, pv.size, p.name AS product_name,
                u.full_name AS performed_by_name
         FROM inventory_transactions it
         JOIN product_variants pv ON pv.id = it.variant_id
         JOIN products p ON p.id = pv.product_id
         LEFT JOIN users u ON u.id = it.performed_by
         ORDER BY it.created_at DESC, it.id DESC
         LIMIT 100`
      );
      res.json({ transactions: rows });
    } catch (err) {
      console.error('[INVENTORY/TRANSACTIONS]', err);
      res.status(500).json({ error: 'Không thể tải lịch sử giao dịch kho.' });
    }
  }
);

export default router;
