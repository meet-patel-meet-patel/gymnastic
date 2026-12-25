import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cx } from '../lib/media';
import { Go } from '../lib/door';
import './button.css';

type Common = { children: ReactNode; className?: string; /** onyx: the main action, a slab with light behind it. line: a second action next to it. */ kind?: 'onyx' | 'line' };
type AsLink = Common & { to: string; href?: never };
type AsAnchor = Common & { href: string; to?: never };
type AsButton = Common & { to?: undefined; href?: undefined } & ButtonHTMLAttributes<HTMLButtonElement>;

export function Button({ kind = 'onyx', className, children, ...rest }: AsLink | AsAnchor | AsButton) {
  const names = cx('btn', kind === 'line' && 'btn-line', className);
  const inner = <span className="btn-text">{children}</span>;
  if ('to' in rest && rest.to !== undefined) return <Go to={rest.to} className={names}>{inner}</Go>;
  if ('href' in rest && rest.href !== undefined) return <a href={rest.href} className={names}>{inner}</a>;
  return <button type="button" {...(rest as ButtonHTMLAttributes<HTMLButtonElement>)} className={names}>{inner}</button>;
}

/** A quiet link inside or after text. */
export function TextLink({ to, href, children, className }: { to?: string; href?: string; children: ReactNode; className?: string }) {
  if (to !== undefined) return <Go to={to} className={cx('tlink', className)}>{children}</Go>;
  return <a href={href} className={cx('tlink', className)}>{children}</a>;
}
