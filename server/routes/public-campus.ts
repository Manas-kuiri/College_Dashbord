import { db } from "../work/common";
export async function GET() {
  const items = await db.find(
    "work_items",
    { kind: "public-notice", status: "Published" },
    {
      projection: { title: 1, detail: 1, date: 1, expires: 1 },
      sort: { date: -1 },
      limit: 50,
    },
  );
  return Response.json(
    {
      items: items.filter(
        (r) =>
          r.expires >=
            new Date().toLocaleDateString("en-CA", {
              timeZone: "Asia/Kolkata",
            }) &&
          r.date <=
            new Date().toLocaleDateString("en-CA", {
              timeZone: "Asia/Kolkata",
            }),
      ),
    },
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
}
