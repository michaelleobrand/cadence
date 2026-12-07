import type { ReactNode } from 'react';
import { ArtImg } from './ui';

/** Secondary page header: the supplied sparse blossom bough at top-left and a serif title. */
export function PageHeader({ title, children, actions }: { title: string; art?: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-header">
      <ArtImg name="botanical/header-bough" className="blossom-print" sizes="(min-width: 1100px) 26rem, 60vw" eager />
      <h1 className="page-title">{title}</h1>
      {(children || actions) && (
        <div className="page-header-row">
          {children}
          {actions && <div className="page-header-actions">{actions}</div>}
        </div>
      )}
    </header>
  );
}
