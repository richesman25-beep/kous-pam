import type { ReactNode } from 'react';

type ActionLinkProps = {
  href: string;
  children: ReactNode;
  variant?: 'primary' | 'outline';
};

export function ActionLink({
  href,
  children,
  variant = 'primary',
}: ActionLinkProps) {
  return (
    <a className={`action action--${variant}`} href={href}>
      {children}
    </a>
  );
}
