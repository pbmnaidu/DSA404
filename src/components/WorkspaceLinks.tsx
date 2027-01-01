import Link from "next/link";
export function WorkspaceLinks({ links }: { links: { href: string; label: string }[] }) {
  return <nav aria-label="Related workspace pages" className="mb-4 flex flex-wrap gap-2">
    {links.map(link => <Link key={link.href} href={link.href}
      className="rounded-md border border-border bg-card px-3 py-2 text-sm font-medium text-primary hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {link.label}
    </Link>)}
  </nav>;
}
