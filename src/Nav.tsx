export type Page = 'actual' | 'reglas' | 'historial' | 'perfil' | 'admin';

export const pageOf = (hash: string): Page =>
  hash === '#reglas' ? 'reglas' : hash === '#historial' ? 'historial' : hash === '#perfil' ? 'perfil' : hash === '#admin' ? 'admin' : 'actual';

interface Props { title: string; status: string; page: Page; isStaff: boolean }

export default function Nav({ title, status, page, isStaff }: Props) {
  const links: [Page, string, string][] = [
    ['actual', '#', 'Torneo actual'],
    ['reglas', '#reglas', 'Reglas'],
    ['historial', '#historial', 'Historial'],
    ['perfil', '#perfil', 'Perfil'],
  ];
  if (isStaff) links.push(['admin', '#admin', 'Panel']);
  return (
    <nav className="nav" aria-label="Secciones">
      <span className="brand">{title}<small>{status}</small></span>
      <div className="links">
        {links.map(([p, href, text]) => (
          <a key={p} href={href} className={p === page ? 'on' : ''} aria-current={p === page ? 'page' : undefined}>{text}</a>
        ))}
      </div>
    </nav>
  );
}
