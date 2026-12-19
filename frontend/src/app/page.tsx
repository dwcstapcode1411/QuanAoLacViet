'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Search,
  Sparkles,
  Tag,
  Copy,
  Check,
  ShoppingBag,
  CalendarClock,
  Store,
  ShieldCheck,
  QrCode,
  ArrowRight,
  Layers,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { formatVnd, LISTING_TYPE_LABEL } from '@/lib/format';
import { Category, Product, Promotion } from '@/types';

const MATERIALS = [
  { value: 'ALL', label: 'Mọi chất liệu' },
  { value: 'Đũi', label: 'Vải Đũi' },
  { value: 'Lanh', label: 'Lanh Mộc' },
  { value: 'Lụa', label: 'Lụa Tơ Tằm' },
  { value: 'Gấm', label: 'Gấm Bảo Lộc' },
];

export default function StorefrontPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [featuredProducts, setFeaturedProducts] = useState<Product[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [listingFilter, setListingFilter] = useState('ALL');
  const [materialFilter, setMaterialFilter] = useState('ALL');
  const [sizeFilter, setSizeFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<{ categories: Category[] }>('/api/catalog/categories'),
      apiFetch<{ promotions: Promotion[] }>('/api/promotions/active'),
      apiFetch<{ products: Product[] }>('/api/products'),
    ])
      .then(([catRes, promoRes, prodRes]) => {
        setCategories(catRes.categories);
        setPromotions(promoRes.promotions);
        setFeaturedProducts(prodRes.products.slice(0, 4));
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    const params = new URLSearchParams();
    if (selectedCategory !== 'ALL') params.set('category', selectedCategory);
    if (listingFilter !== 'ALL') params.set('listingType', listingFilter);
    if (materialFilter !== 'ALL') params.set('material', materialFilter);
    if (sizeFilter !== 'ALL') params.set('size', sizeFilter);
    if (searchTerm.trim()) params.set('search', searchTerm.trim());

    apiFetch<{ products: Product[] }>(`/api/products?${params.toString()}`)
      .then((res) => {
        if (mounted) setProducts(res.products);
      })
      .catch(console.error)
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [selectedCategory, listingFilter, materialFilter, sizeFilter, searchTerm]);

  const copyCode = (code: string) => {
    navigator.clipboard?.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 1800);
  };

  return (
    <div className="space-y-10">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-lac-crimson via-[#761E16] to-[#3B0F0B] p-7 text-white shadow-xl md:p-10">
        <div className="relative z-10 grid items-center gap-8 md:grid-cols-12">
          <div className="space-y-4 md:col-span-8">
            <div className="inline-flex items-center gap-2 rounded-full border border-lac-gold/60 bg-black/25 px-3.5 py-1 text-xs font-medium text-amber-200">
              <Sparkles className="h-3.5 w-3.5 text-lac-gold" />
              Quần Áo Lạc Việt &bull; Mua Sắm &amp; Cho Thuê Trang Phục Việt
            </div>
            <h1 className="font-serif text-3xl font-bold leading-tight sm:text-4xl lg:text-5xl">
              Tinh Hoa Cổ Phục &amp; Chất Liệu Làng Nghề Việt Nam
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-amber-50/90 sm:text-base">
              Từ Áo Tấc, Nhật Bình cung đình Huế đến Sơ mi đũi Nam Cao và Khăn lụa Vạn Phúc. Mua sắm trực tuyến hoặc đặt thuê theo ngày, hẹn lịch thử vừa vặn tại cửa hàng và khám phá câu chuyện văn hóa trên từng trang phục.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <a
                href="#catalog"
                className="inline-flex items-center gap-2 rounded-full bg-lac-gold px-5 py-2.5 text-sm font-bold text-lac-ink shadow transition hover:bg-amber-400"
              >
                <ShoppingBag className="h-4 w-4" />
                Khám phá Cửa hàng
              </a>
              <Link
                href="/stylist"
                className="inline-flex items-center gap-2 rounded-full border border-white/40 bg-white/10 px-5 py-2.5 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/20"
              >
                <Sparkles className="h-4 w-4 text-lac-gold" />
                Trợ lý AI Stylist
              </Link>
              <Link
                href="/qr/QR-LV-AT01-DO-M"
                className="inline-flex items-center gap-2 rounded-full border border-amber-300/40 bg-black/20 px-4 py-2.5 text-sm font-semibold text-amber-100 transition hover:bg-black/35"
              >
                <QrCode className="h-4 w-4 text-lac-gold" />
                Quét QR mác áo
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:col-span-4">
            <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
                <Store className="h-4 w-4" />
                Đặt Lịch Thử Đồ Tại Cửa Hàng
              </div>
              <p className="mt-1 text-xs text-white/85">
                Giữ sẵn size yêu thích tại quầy, thử vừa vặn trước khi mua hoặc thuê.
              </p>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
                <ShieldCheck className="h-4 w-4" />
                Đặc Quyền Thành Viên Hạng Vàng
              </div>
              <p className="mt-1 text-xs text-white/85">
                Tích điểm x1.5 và miễn 100% tiền cọc tiền mặt khi thuê cổ phục.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Holiday Promotions Banner */}
      {promotions.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-serif text-xl font-bold text-lac-ink">
              <Tag className="h-5 w-5 text-lac-crimson" />
              Ưu Đãi Ngày Lễ Đặc Biệt Đang Hoạt Động
            </h2>
            <span className="text-xs text-lac-muted">
              Sao chép mã để áp dụng ngay tại bước thanh toán
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {promotions.map((promo) => (
              <div
                key={promo.id}
                className="flex flex-col justify-between rounded-2xl border border-amber-200 bg-gradient-to-br from-white to-amber-50/75 p-4 shadow-sm"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-lac-crimson/10 px-2.5 py-0.5 text-[11px] font-bold text-lac-crimson">
                      {promo.holiday_theme || 'Ngày lễ'}
                    </span>
                    <span className="text-[11px] font-semibold text-lac-jade">
                      {promo.applicable_to === 'ALL'
                        ? 'Mua & Thuê'
                        : promo.applicable_to === 'SALE'
                        ? 'Mua hàng'
                        : 'Chỉ thuê'}
                    </span>
                  </div>
                  <div className="mt-2 font-serif text-base font-bold text-lac-ink">
                    {promo.name}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-lac-muted">
                    {promo.description}
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-amber-200/60 pt-2.5">
                  <span className="font-mono text-sm font-bold tracking-wider text-lac-crimson">
                    {promo.code}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyCode(promo.code)}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs font-semibold text-lac-ink hover:border-lac-crimson hover:text-lac-crimson"
                  >
                    {copiedCode === promo.code ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-lac-jade" />
                        Đã chép
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Sao chép mã
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Featured Products */}
      {featuredProducts.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-xl font-bold text-lac-ink">
              Tuyệt Tác Di Sản Nổi Bật
            </h2>
            <a
              href="#catalog"
              className="inline-flex items-center gap-1 text-xs font-bold text-lac-crimson hover:underline"
            >
              Xem toàn bộ 12 mẫu <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {featuredProducts.map((item) => (
              <Link
                key={item.id}
                href={`/products/${item.id}`}
                className="group flex flex-col overflow-hidden rounded-2xl border border-amber-200/80 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-lac-crimson/50 hover:shadow-md"
              >
                <div className="relative aspect-[5/4] overflow-hidden bg-lac-sand/50">
                  <img
                    src={item.image_url || '/images/products/ao-tac-lac-hong.svg'}
                    alt={item.name}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                  <span className="absolute left-2.5 top-2.5 rounded-full bg-lac-crimson/90 px-2.5 py-0.5 text-[10px] font-bold text-white">
                    {LISTING_TYPE_LABEL[item.listing_type]}
                  </span>
                </div>
                <div className="p-3.5">
                  <h3 className="font-serif text-sm font-bold text-lac-ink group-hover:text-lac-crimson">
                    {item.name}
                  </h3>
                  <div className="mt-1 text-[11px] text-lac-muted line-clamp-1">
                    {item.material}
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs font-bold">
                    <span className="text-lac-crimson">
                      {item.listing_type === 'RENT_ONLY'
                        ? `Thuê ${formatVnd(item.rental_price_per_day)}/ng`
                        : formatVnd(item.base_price)}
                    </span>
                    <span className="text-lac-jade">Chi tiết &rarr;</span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Catalog Quick Filters & Grid */}
      <section id="catalog" className="space-y-5">
        <div className="space-y-4 rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
          {/* Quick Tabs: Sale vs Rent & Material */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-lac-muted">
                Hình thức:
              </span>
              {[
                { val: 'ALL', label: 'Tất cả' },
                { val: 'BUYABLE', label: 'Mua hàng' },
                { val: 'RENTABLE', label: 'Thuê trang phục' },
              ].map((m) => (
                <button
                  key={m.val}
                  type="button"
                  onClick={() => setListingFilter(m.val)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                    listingFilter === m.val
                      ? 'bg-lac-crimson text-white shadow-sm'
                      : 'bg-lac-cream text-lac-ink hover:bg-lac-sand'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-lac-muted">
                <Layers className="h-3.5 w-3.5 text-lac-gold" />
                Chất liệu:
              </span>
              {MATERIALS.map((mat) => (
                <button
                  key={mat.value}
                  type="button"
                  onClick={() => setMaterialFilter(mat.value)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    materialFilter === mat.value
                      ? 'bg-lac-gold text-lac-ink shadow-sm'
                      : 'border border-stone-200 bg-white text-lac-ink hover:border-lac-gold'
                  }`}
                >
                  {mat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSelectedCategory('ALL')}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  selectedCategory === 'ALL'
                    ? 'bg-lac-ink text-white'
                    : 'bg-lac-sand/60 text-lac-ink hover:bg-lac-sand'
                }`}
              >
                Tất cả danh mục
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.slug)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    selectedCategory === cat.slug
                      ? 'bg-lac-ink text-white'
                      : 'bg-lac-sand/60 text-lac-ink hover:bg-lac-sand'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:w-56 sm:flex-initial">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
                <input
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Tìm Áo Tấc, Đũi, Lụa..."
                  className="w-full rounded-xl border border-stone-200 py-1.5 pl-9 pr-3 text-sm focus:border-lac-crimson focus:outline-none"
                />
              </div>

              <select
                value={sizeFilter}
                onChange={(e) => setSizeFilter(e.target.value)}
                className="rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-sm font-medium focus:border-lac-crimson focus:outline-none"
              >
                <option value="ALL">Mọi Size</option>
                <option value="S">Size S</option>
                <option value="M">Size M</option>
                <option value="L">Size L</option>
                <option value="XL">Size XL</option>
              </select>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-96 animate-pulse rounded-2xl border border-stone-200 bg-white/70"
              />
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-12 text-center text-sm text-lac-muted">
            Không tìm thấy sản phẩm phù hợp với bộ lọc hiện tại.
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product) => {
              const canBuy =
                product.listing_type === 'SALE_ONLY' || product.listing_type === 'BOTH';
              const canRent =
                product.listing_type === 'RENT_ONLY' || product.listing_type === 'BOTH';
              const sampleQr = product.variants[0]?.qr_token;

              return (
                <article
                  key={product.id}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-lac-crimson/40 hover:shadow-md"
                >
                  <Link
                    href={`/products/${product.id}`}
                    className="relative aspect-[6/7] overflow-hidden bg-lac-sand/40"
                  >
                    <img
                      src={product.image_url || '/images/products/ao-dai-ngu-than.svg'}
                      alt={product.name}
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                    />
                    <span
                      className={`absolute left-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-bold shadow-sm ${
                        product.listing_type === 'RENT_ONLY'
                          ? 'bg-lac-jade text-white'
                          : product.listing_type === 'BOTH'
                          ? 'bg-lac-gold text-lac-ink'
                          : 'bg-lac-crimson text-white'
                      }`}
                    >
                      {LISTING_TYPE_LABEL[product.listing_type]}
                    </span>
                    <span className="absolute bottom-3 right-3 rounded-full bg-black/65 px-2.5 py-0.5 text-[11px] font-medium text-white">
                      Sẵn kho: {product.total_available}
                    </span>
                  </Link>

                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-lac-muted">
                        <span>{product.category_name}</span>
                        {sampleQr && (
                          <Link
                            href={`/qr/${encodeURIComponent(sampleQr)}`}
                            className="inline-flex items-center gap-1 rounded bg-lac-cream px-1.5 py-0.5 font-mono text-[10px] text-lac-crimson hover:bg-lac-sand"
                          >
                            <QrCode className="h-3 w-3" />
                            QR
                          </Link>
                        )}
                      </div>
                      <Link href={`/products/${product.id}`}>
                        <h3 className="mt-1 font-serif text-lg font-bold text-lac-ink group-hover:text-lac-crimson">
                          {product.name}
                        </h3>
                      </Link>
                      <p className="mt-1 line-clamp-2 text-xs text-lac-muted">
                        {product.cultural_story}
                      </p>
                    </div>

                    <div className="mt-4 space-y-2.5 border-t border-stone-100 pt-3">
                      <div className="flex items-center justify-between text-sm">
                        {canBuy ? (
                          <div>
                            <span className="text-[11px] text-lac-muted">Mua: </span>
                            <span className="font-bold text-lac-crimson">
                              {formatVnd(product.base_price)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-stone-400">Chỉ cho thuê</span>
                        )}

                        {canRent && (
                          <div className="flex items-center gap-1 text-lac-jade">
                            <CalendarClock className="h-3.5 w-3.5" />
                            <span className="font-bold">
                              {formatVnd(product.rental_price_per_day)}/ng
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        {product.variants.slice(0, 4).map((v) => (
                          <span
                            key={v.id}
                            className={`rounded-md px-2 py-0.5 text-[10px] font-medium ${
                              v.available_qty > 0
                                ? 'bg-stone-100 text-stone-700'
                                : 'bg-stone-100/60 text-stone-400 line-through'
                            }`}
                          >
                            {v.color} ({v.size})
                          </span>
                        ))}
                      </div>

                      <Link
                        href={`/products/${product.id}`}
                        className="block w-full rounded-xl bg-lac-cream py-2 text-center text-xs font-bold text-lac-crimson transition hover:bg-lac-crimson hover:text-white"
                      >
                        Xem chi tiết &amp; Chọn Size
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
