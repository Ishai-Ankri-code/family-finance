import Review from "@/components/Review";
import { getFinance } from "@/lib/finance";

export default async function ReviewPage() {
  const f = (await getFinance())!;
  return <Review items={f.reviewItems().map((e) => ({ id: e.id, owner: e.owner, month: e.month, date: e.date, category: e.category, amount: e.amount, description: e.description, crossUpload: e.crossUpload }))} />;
}
