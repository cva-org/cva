'use client';

import { cn } from '@repo/ui/lib/cn';
import { Link } from '@repo/web-core/navigation';
import Image from 'next/image';
import logo from '@/components/logo.svg';

export function SiteLogo({ textClassName }: { textClassName?: string }) {
  return (
    <Link to="/" aria-label="CVA" className="flex shrink-0 items-center gap-2">
      <Image src={logo} alt="" width={50} height={36} unoptimized className="h-9 w-auto" />
      <span
        className={cn(
          'text-[18px]/7 font-bold tracking-[-0.45px] whitespace-nowrap text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.75)]',
          textClassName,
        )}
      >
        CVA
      </span>
    </Link>
  );
}
