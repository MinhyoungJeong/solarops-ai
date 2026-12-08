import { AssetOverview } from "@/components/ops/AssetOverview";

export const dynamic = "force-dynamic";

export default function AssetsPage() {
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <AssetOverview />
    </div>
  );
}
