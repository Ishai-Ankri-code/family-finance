import Rail from "@/components/Rail";
import NoAccess from "@/components/NoAccess";
import { getFinance } from "@/lib/finance";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const f = await getFinance();
  if (!f) return <NoAccess />;
  return (
    <div className="shell">
      <Rail reviewCount={f.reviewItems().length} connections={f.snapshot.connections} asOf={f.snapshot.as_of} person={f.person} />
      <main>{children}</main>
    </div>
  );
}
export const maxDuration = 300;
