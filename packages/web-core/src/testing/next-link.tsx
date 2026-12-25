import type { ComponentProps, MouseEvent } from 'react';
import { useRouter } from './next-navigation';

type Props = Omit<ComponentProps<'a'>, 'href'> & {
  href: string;
  replace?: boolean;
  scroll?: boolean;
  prefetch?: boolean | null;
  onNavigate?: (event: { preventDefault: () => void }) => void;
};

/** Stand-in for next/link in tests: follows same-origin links through the test router. */
export default function Link({
  href,
  replace,
  scroll: _scroll,
  prefetch: _prefetch,
  onNavigate,
  onClick,
  ...props
}: Props) {
  const router = useRouter();
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey) return;
    if (props.target === '_blank') return;
    event.preventDefault();
    let cancelled = false;
    onNavigate?.({ preventDefault: () => (cancelled = true) });
    if (cancelled) return;
    if (replace) router.replace(href);
    else router.push(href);
  };
  return <a href={href} onClick={handleClick} {...props} />;
}
