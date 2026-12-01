import { Empty, PageHeader } from "@vitavision/ui";

export function Ecosystem() {
  return (
    <>
      <PageHeader title="Ecosystem" />
      <Empty className="mt-4">The dependency map between your crates and packages arrives with the collector (phase 2).</Empty>
    </>
  );
}
