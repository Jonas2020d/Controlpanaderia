/**
 * Reads an image file from the user's device or camera and compresses it
 * into a lightweight JPEG data URL suitable for localStorage persistence.
 */
export function compressImageFile(
  file: File,
  maxDimension = 800,
  quality = 0.78
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Selecciona un archivo de imagen válido (JPG, PNG o WebP).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        reject(new Error('No se pudo procesar la imagen.'));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('El formato de la imagen no es compatible.'));
      img.onload = () => {
        let { width, height } = img;
        if (width <= 0 || height <= 0) {
          reject(new Error('Dimensiones de imagen no válidas.'));
          return;
        }

        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }

        // White background avoids black transparency when converting PNG/WebP to JPEG
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        try {
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch {
          reject(new Error('No se pudo optimizar la imagen.'));
        }
      };
      img.src = dataUrl;
    };

    reader.readAsDataURL(file);
  });
}
