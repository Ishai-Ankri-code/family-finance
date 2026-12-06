import { handleSchedule } from "@vercel/schedules";
import { runSync } from "@/lib/financy-sync";

export const maxDuration = 300;

// Private: only Vercel's scheduler can invoke this function (schedule/v1beta trigger).
export const POST = handleSchedule(async (metadata) => {
  const result = await runSync();
  console.log(`financy sync ${metadata.executionId}: ${result.accounts} accounts, ${result.transactions} transactions`);
});
