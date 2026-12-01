import { Empty, PageHeader } from "@vitavision/ui";

export function Queue() {
  return (
    <>
      <PageHeader title="Queue" />
      <Empty className="mt-4">Tasks you delegate with “Do it” show here with their PRs (phase 4).</Empty>
    </>
  );
}
