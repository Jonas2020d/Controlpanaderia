import React, { useEffect, useState } from 'react';
import { Wheat } from 'lucide-react';

interface ProductVisualProps {
  name: string;
  category?: string;
  imageUrl?: string;
  className?: string;
}

export const ProductVisual: React.FC<ProductVisualProps> = ({
  name,
  category,
  imageUrl,
  className = 'aspect-[4/3] w-full',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [imageUrl]);

  if (imageUrl && !failed) {
    return (
      <div className={`relative overflow-hidden bg-stone-100 ${className}`}>
        <img
          src={imageUrl}
          alt={name}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-br from-stone-100 via-[#F2EFE9] to-amber-50/70 flex flex-col items-center justify-center p-4 text-center ${className}`}
    >
      <Wheat className="h-6 w-6 text-amber-800/60 mb-1.5" strokeWidth={1.6} />
      <span className="font-display text-sm font-semibold text-stone-800 leading-tight line-clamp-2">
        {name}
      </span>
      {category && (
        <span className="text-[11px] text-stone-500 mt-0.5">{category}</span>
      )}
    </div>
  );
};
