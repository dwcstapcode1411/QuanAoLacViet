/**
 * Shared HTML5 Canvas image compression helpers for Quần Áo Lạc Việt.
 * Ensures product/color uploads and customer try-on photos stay compact & crisp.
 */

export async function compressImageFileToDataUrl(
  file: File,
  maxWidth = 800,
  quality = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Trình duyệt không hỗ trợ xử lý ảnh Canvas.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('Không thể đọc dữ liệu hình ảnh.'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh từ thiết bị.'));
    reader.readAsDataURL(file);
  });
}

export async function compressSourceToBlob(
  source: File | HTMLVideoElement,
  maxWidth = 960,
  quality = 0.84
): Promise<Blob> {
  if (source instanceof HTMLVideoElement) {
    const vw = source.videoWidth || 720;
    const vh = source.videoHeight || 960;
    const scale = vw > maxWidth ? maxWidth / vw : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(vw * scale));
    canvas.height = Math.max(1, Math.round(vh * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Không thể chụp khung hình camera.');
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
    );
    if (!blob) throw new Error('Không thể tạo ảnh từ camera.');
    return blob;
  }

  const dataUrl = await compressImageFileToDataUrl(source, maxWidth, quality);
  const res = await fetch(dataUrl);
  return res.blob();
}
