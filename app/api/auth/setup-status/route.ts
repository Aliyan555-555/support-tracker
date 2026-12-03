import { db } from "@/lib/db";

export async function GET() {
  const adminCount = await db.user.count();
  return Response.json({ setupRequired: adminCount === 0, setupAvailable: Boolean(process.env.BOOTSTRAP_TOKEN) });
}
