import React, { useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { sanitizeImageUrl } from '../../utils/saleValidation';

interface ProductThumbnailProps {
  src?: string | null;
  alt: string;
  className?: string;
  iconClassName?: string;
}

export const ProductThumbnail: React.FC<ProductThumbnailProps> = ({
  src,
  alt,
  className = 'h-10 w-10 rounded-lg bg-[#F1F3EB] border border-[#E5E9DF] flex items-center justify-center overflow-hidden shrink-0',
  iconClassName = 'h-4 w-4 text-[#596054]',
}) => {
  const safeSrc = sanitizeImageUrl(src);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [safeSrc]);

  if (!safeSrc || hasError) {
    return (
      <div className={className} aria-label={alt}>
        <Package className={iconClassName} />
      </div>
    );
  }

  return (
    <div className={className}>
      <img
        src={safeSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        className="h-full w-full object-cover"
        onError={() => setHasError(true)}
      />
    </div>
  );
};
