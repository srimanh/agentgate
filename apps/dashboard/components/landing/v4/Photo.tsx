import { cn } from "@/components/ui/cn";

/**
 * Pre-processed duotone/halftone photo (public/img/photo-*.{avif,webp}, 1200×800).
 * See public/img/CREDITS.md. Always illustrative, never of the incident itself.
 */
export function Photo({
  name,
  alt,
  className,
  imgClassName,
  priority,
  sizes = "100vw",
}: {
  name: string;
  alt: string;
  className?: string;
  imgClassName?: string;
  priority?: boolean;
  sizes?: string;
}) {
  return (
    <picture className={cn("block", className)}>
      <source type="image/avif" srcSet={`/img/${name}.avif`} sizes={sizes} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/img/${name}.webp`}
        alt={alt}
        width={1200}
        height={800}
        sizes={sizes}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        className={cn("block aspect-[3/2] h-auto w-full object-cover", imgClassName)}
      />
    </picture>
  );
}

export const PHOTO_NOTE = "Illustrative photo · not from the incident";
