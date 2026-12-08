import { NextRequest, NextResponse } from "next/server";
import { getSiteWeather } from "@/lib/weather-kma.server";
import type { SiteId } from "@/lib/site-layout";

const SITES: SiteId[] = ["daejeon-a", "daejeon-b", "daejeon-c", "priority-demo"];

export async function GET(request: NextRequest) {
  const site = request.nextUrl.searchParams.get("site") as SiteId | null;
  if (!site || !SITES.includes(site)) {
    return NextResponse.json({ ok: false, error: "Unknown site" }, { status: 400 });
  }
  const snapshot = await getSiteWeather(site);
  return NextResponse.json(snapshot, { status: snapshot.ok ? 200 : 503 });
}
