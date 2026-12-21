import { getUser } from "@/lib/auth/server";
import { financeCsv, financeRange, getFinanceRows } from "@/server/finance";

// CSV download for the finance page. The proxy already hides /admin from non-admins; checked again here.
export async function GET(request: Request) {
  const user = await getUser();
  if (user?.role !== "admin") return new Response("Not found", { status: 404 });
  const params = new URL(request.url).searchParams;
  const range = financeRange(params.get("from"), params.get("to"));
  if (!range) return new Response("Огнооны муж буруу (дээд тал нь 366 хоног).", { status: 400 });
  const csv = financeCsv(await getFinanceRows(range));
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="maison-finance-${range.from}_${range.to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
