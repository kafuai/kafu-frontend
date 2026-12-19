import JobForm from "@/components/recruitment/JobForm";

export default async function EditJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <JobForm mode="edit" jobId={id} />;
}